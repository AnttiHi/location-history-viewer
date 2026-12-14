import { BlobReader, ZipReader, configure } from "@zip.js/zip.js";
import { DatasetBuilder } from "./columns";
import { createTcxParser } from "./tcx";

// This already runs in a worker.
configure({ useWebWorkers: false });

// File ending -> source of its points and how to read it. The source follows from the format alone,
// so renaming a phone export cannot make it pass for an activity.
const FORMATS = { tcx: { source: "activity", createParser: createTcxParser } };
const PROGRESS_INTERVAL = 200;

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

// Each item is one file to read, either on its own or inside a zip.
async function listItems(files, stats) {
    const items = [];
    const zips = [];
    for (const file of files) {
        if (isZip(file.name)) {
            const zip = new ZipReader(new BlobReader(file));
            try {
                for (const entry of await zip.getEntries()) {
                    if (entry.directory) continue;
                    if (!formatOf(entry.filename)) stats.unsupported++;
                    else items.push({ name: entry.filename, size: entry.uncompressedSize, writeTo: (writable) => entry.getData(writable) });
                }
                zips.push(zip);
            } catch {
                stats.broken++;
            }
        } else if (formatOf(file.name)) {
            items.push({ name: file.name, size: file.size, writeTo: (writable) => file.stream().pipeTo(writable) });
        } else {
            stats.unsupported++;
        }
    }
    return { items, close: () => Promise.all(zips.map((zip) => zip.close())) };
}

// Reads the points of the given files. Broken files are skipped and counted.
// Returns { datasets: { [source]: dataset }, stats }.
export async function importFiles(files, onProgress = () => {}) {
    const stats = { read: 0, broken: 0, unsupported: 0, withoutPosition: 0 };
    const builders = {};
    const { items, close } = await listItems(files, stats);
    const size = items.reduce((sum, item) => sum + item.size, 0);
    let bytesRead = 0;
    let lastReport = -Infinity;

    const reportProgress = () => {
        const now = performance.now();
        if (now - lastReport < PROGRESS_INTERVAL) return;
        lastReport = now;
        const points = Object.values(builders).reduce((sum, builder) => sum + builder.length, 0);
        onProgress({ stage: "reading", done: size > 0 ? Math.min(1, bytesRead / size) : 0, points });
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
            await Promise.all([item.writeTo(counter.writable), readAll(contents, (bytes) => parser.write(bytes))]);
            stats.withoutPosition += parser.end().withoutPosition;
            stats.read++;
        } catch (error) {
            // Running out of memory is not the fault of the file, so it is not hidden as one that is broken.
            if (error instanceof RangeError) throw error;
            builder.rollBack(mark);
            stats.broken++;
        }
        bytesRead = bytesBefore + item.size;
    }
    await close();

    onProgress({ stage: "sorting", done: 1, points: Object.values(builders).reduce((sum, builder) => sum + builder.length, 0) });
    const datasets = {};
    for (const source in builders) {
        if (builders[source].length > 0) datasets[source] = builders[source].finish();
    }
    return { datasets, stats };
}
