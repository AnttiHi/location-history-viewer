import { BlobReader, BlobWriter, ZipReader, configure } from "@zip.js/zip.js";
import { BYTES_PER_POINT, DatasetBuilder } from "./columns";
import { getFileKey } from "./fileKey";
import { createFitParser } from "./formats/fit";
import { createGpxParser } from "./formats/gpx";
import { createJsonParser } from "./formats/json";
import { createKmlParser } from "./formats/kml";
import { createTcxParser } from "./formats/tcx";

// This already runs in a worker.
configure({ useWebWorkers: false });

// File ending -> source of its points and how to read it. The source follows from the format alone,
// so renaming a phone export cannot make it pass for an activity.
// A parser takes the file in pieces with write(bytes), and throws if it is broken. end() can return how many
// activities were left out as withoutPosition, and recognised as false for a file that has nothing to read.
const FORMATS = {
    tcx: { source: "activity", createParser: createTcxParser },
    gpx: { source: "activity", createParser: createGpxParser },
    fit: { source: "activity", createParser: createFitParser },
    kml: { source: "activity", createParser: createKmlParser },
    json: { source: "location_history", createParser: createJsonParser },
};
const PROGRESS_INTERVAL = 200;
// Browsers compress what they save, real activities to about half. Below this it surely does not fit.
const SMALLEST_SAVED_SHARE = 1 / 3;

const isZip = (name) => /\.zip$/i.test(name);
const isGzip = (name) => /\.gz$/i.test(name);
const formatOf = (name) => FORMATS[/\.([^.]+?)(?:\.gz)?$/i.exec(name)?.[1].toLowerCase()];

async function readAll(stream, onBytes) {
    const reader = stream.getReader();
    try {
        for (let part = await reader.read(); !part.done; part = await reader.read()) onBytes(part.value);
    } catch (error) {
        // Stops whatever still writes to the stream.
        reader.cancel(error).catch(() => {});
        throw error;
    }
}

// Each item is one file to read, either on its own or inside a zip. Those with a known key are left out.
// A zip is always looked into, as it can have files that could not be read when it was last imported.
async function listItems(files, knownKeys, stats) {
    const items = [];
    const zips = [];
    const known = new Set(knownKeys);
    const addItem = (item) => {
        if (known.has(item.key)) {
            stats.alreadyImported++;
        } else {
            known.add(item.key);
            items.push(item);
        }
    };

    async function addZip(getBlob, getPicked) {
        try {
            const zip = new ZipReader(new BlobReader(await getBlob()));
            const entries = await zip.getEntries();
            const picked = await getPicked();
            zips.push(zip);
            for (const entry of entries) {
                if (entry.directory) continue;
                if (isZip(entry.filename)) {
                    // Garmin's export has its activities in zips inside the zip.
                    await addZip(() => entry.getData(new BlobWriter()), () => picked);
                } else if (formatOf(entry.filename)) {
                    addItem({
                        key: `${entry.uncompressedSize}-${entry.signature}`, // the zip lists a checksum of each file
                        picked,
                        name: entry.filename,
                        size: entry.uncompressedSize,
                        writeTo: (writable) => entry.getData(writable),
                    });
                } else {
                    stats.unsupported++;
                }
            }
        } catch {
            stats.broken++;
        }
    }

    for (const file of files) {
        if (isZip(file.name)) {
            await addZip(() => file, async () => ({ key: await getFileKey(file), name: file.name, size: file.size }));
        } else if (formatOf(file.name)) {
            try {
                const key = await getFileKey(file);
                const picked = { key, name: file.name, size: file.size };
                addItem({ ...picked, picked, writeTo: (writable) => file.stream().pipeTo(writable) });
            } catch {
                stats.broken++;
            }
        } else {
            stats.unsupported++;
        }
    }
    return { items, close: () => Promise.all(zips.map((zip) => zip.close())) };
}

// Reads the points of the given files. Broken files are skipped and counted, and so are those with a
// known key. It stops when the points surely take more than maxBytes to save.
// Returns { datasets: { [source]: dataset }, files, stats }, where files are the picked files that
// something was read from, each with the keys of its contents.
export async function importFiles(files, { knownKeys = [], maxBytes = Infinity, onProgress = () => {} } = {}) {
    const stats = { read: 0, broken: 0, unsupported: 0, withoutPosition: 0, alreadyImported: 0 };
    const readFrom = new Map();
    const builders = {};
    const { items, close } = await listItems(files, knownKeys, stats);
    const size = items.reduce((sum, item) => sum + item.size, 0);
    let bytesRead = 0;
    let lastReport = -Infinity;
    const countPoints = () => Object.values(builders).reduce((sum, builder) => sum + builder.length, 0);

    // Looked at all the time, as a single file can have the history of many years.
    const checkSpace = () => {
        if (countPoints() * BYTES_PER_POINT * SMALLEST_SAVED_SHARE > maxBytes) {
            throw new DOMException("The points do not fit in the browser's storage", "QuotaExceededError");
        }
    };

    const reportProgress = () => {
        const now = performance.now();
        if (now - lastReport < PROGRESS_INTERVAL) return;
        lastReport = now;
        onProgress({ stage: "reading", done: size > 0 ? Math.min(1, bytesRead / size) : 0, points: countPoints() });
    };

    for (const item of items) {
        const { source, createParser } = formatOf(item.name);
        const builder = (builders[source] ??= new DatasetBuilder());
        const mark = builder.mark();
        const bytesBefore = bytesRead;
        try {
            const parser = createParser(builder);
            const counter = new TransformStream({
                transform(bytes, controller) {
                    bytesRead += bytes.length;
                    reportProgress();
                    controller.enqueue(bytes);
                },
            });
            const contents = isGzip(item.name) ? counter.readable.pipeThrough(new DecompressionStream("gzip")) : counter.readable;
            await Promise.all([item.writeTo(counter.writable), readAll(contents, (bytes) => {
                parser.write(bytes);
                checkSpace();
            })]);
            const { withoutPosition = 0, recognised = true } = await parser.end();
            checkSpace();
            // Not remembered as read, as a later version of the app may know what to do with it.
            if (!recognised) {
                stats.unsupported++;
                continue;
            }
            stats.withoutPosition += withoutPosition;
            stats.read++;
            if (!readFrom.has(item.picked)) readFrom.set(item.picked, []);
            readFrom.get(item.picked).push(item.key);
        } catch (error) {
            // Running out of memory or space is not the fault of the file, so it is not hidden as one that is broken.
            if (error instanceof RangeError || error.name === "QuotaExceededError") throw error;
            builder.rollBack(mark);
            stats.broken++;
        } finally {
            bytesRead = bytesBefore + item.size;
        }
    }
    await close();

    onProgress({ stage: "sorting", done: 1, points: countPoints() });
    const datasets = {};
    for (const source in builders) {
        if (builders[source].length > 0) datasets[source] = builders[source].finish();
    }
    return { datasets, files: [...readFrom].map(([picked, contents]) => ({ ...picked, contents })), stats };
}
