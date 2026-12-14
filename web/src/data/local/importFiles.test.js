/**
 * @vitest-environment node
 */
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { BlobWriter, Uint8ArrayReader, ZipWriter } from '@zip.js/zip.js';
import { importFiles } from './importFiles';

const fixture = (name) => new Uint8Array(readFileSync(`src/data/local/fixtures/${name}`));
const noStats = { read: 0, broken: 0, unsupported: 0, withoutPosition: 0, alreadyImported: 0 };
const file = (name, contents) => new File([contents], name);

async function zip(name, entries) {
    const writer = new ZipWriter(new BlobWriter());
    for (const [path, contents] of Object.entries(entries)) await writer.add(path, new Uint8ArrayReader(contents));
    return file(name, await writer.close());
}

test('reads plain, gzipped and zipped files', async () => {
    const google = fixture('google.tcx');
    const alone = await importFiles([file('a.tcx', google)]);

    expect(alone.datasets.activity.length).toBe(7);
    expect(alone.stats).toEqual({ ...noStats, read: 1, withoutPosition: 1 });
    for (const other of [
        file('a.TCX.gz', gzipSync(google)),
        await zip('takeout.zip', { 'Takeout/Fit/Activities/a.tcx': google }),
        await zip('takeout.zip', { 'a.tcx.gz': gzipSync(google) }),
    ]) {
        const { datasets, stats } = await importFiles([other]);
        expect({ datasets, stats }).toEqual({ datasets: alone.datasets, stats: alone.stats });
    }
});

test('skips broken files and loads the rest', async () => {
    const { datasets, stats } = await importFiles([
        await zip('takeout.zip', {
            'good.tcx': fixture('every-field.tcx'),
            'cut-off.tcx': fixture('cut-off.tcx'),
            'bad-position.tcx': fixture('bad-position.tcx'),
            'not-gzip.tcx.gz': fixture('google.tcx'),
            'archive_browser.html': new Uint8Array([1]),
        }),
        file('not-a-zip.zip', 'hello'),
        file('good-too.tcx', fixture('google.tcx')),
    ]);

    expect(stats).toEqual({ ...noStats, read: 2, broken: 4, unsupported: 1, withoutPosition: 1 });
    expect(datasets.activity.length).toBe(4 + 7);
    expect(datasets.activity.activities).toHaveLength(3);
});

test('finds nothing in files without activities', async () => {
    const { datasets, stats } = await importFiles([
        file('photo.jpg', 'x'),
        file('tcx', 'x'),
        file('yoga.tcx', fixture('no-route.tcx')),
    ]);

    expect(datasets).toEqual({});
    expect(stats).toEqual({ ...noStats, read: 1, unsupported: 2, withoutPosition: 1 });
});

test('reports progress, ending with sorting', async () => {
    const progress = [];
    await importFiles([file('a.tcx', fixture('google.tcx'))], { onProgress: (value) => progress.push(value) });

    expect(progress[0]).toMatchObject({ stage: 'reading', done: 1 });
    expect(progress.at(-1)).toEqual({ stage: 'sorting', done: 1, points: 7 });
});

test('a repeated export only reads what is new or was broken', async () => {
    const old = { 'a.tcx': fixture('google.tcx'), 'b.tcx': fixture('cut-off.tcx'), 'yoga.tcx': fixture('no-route.tcx') };
    const first = await importFiles([await zip('first.zip', old)]);
    expect(first.files).toMatchObject([{ name: 'first.zip', contents: [expect.any(String), expect.any(String)] }]);

    const knownKeys = first.files[0].contents;
    const again = await importFiles([await zip('second.zip', { ...old, 'new.tcx': fixture('every-field.tcx') })], { knownKeys });

    expect(again.stats).toEqual({ ...noStats, read: 1, broken: 1, alreadyImported: 2 });
    expect(again.datasets.activity.length).toBe(4);
    expect(again.files).toMatchObject([{ name: 'second.zip', contents: [expect.any(String)] }]);
});

test('recognises files picked again, also under another name', async () => {
    const { files: [{ contents: knownKeys }] } = await importFiles([file('a.tcx', fixture('google.tcx'))]);
    const again = await importFiles([file('b.tcx', fixture('google.tcx')), file('c.tcx', fixture('every-field.tcx'))], { knownKeys });

    expect(again.stats).toMatchObject({ read: 1, alreadyImported: 1 });
    expect(again.files).toMatchObject([{ name: 'c.tcx' }]);
});

test('works where the browser does not offer hashing', async () => {
    vi.stubGlobal('crypto', {});
    const picked = file('a.tcx', fixture('google.tcx'));
    const { files: [{ contents: knownKeys }] } = await importFiles([picked]);

    expect((await importFiles([picked], { knownKeys })).stats).toMatchObject({ read: 0, alreadyImported: 1 });
    vi.unstubAllGlobals();
});

test('stops when the points do not fit, even compressed to a third', async () => {
    const files = [file('a.tcx', fixture('google.tcx'))];

    await expect(importFiles(files, { maxBytes: 69 })).rejects.toMatchObject({ name: 'QuotaExceededError' });
    await expect(importFiles(files, { maxBytes: 70 })).resolves.toBeDefined();
});

test('reads every format, and keeps activities apart from location history', async () => {
    const names = ['run.gpx', 'places.kml', 'ride.fit', 'records.json', 'timeline.json', 'other.json', 'fit-heart-rate.json', 'cut-off.fit'];
    const { datasets, files, stats } = await importFiles([
        await zip('takeout.zip', Object.fromEntries(names.map((name) => [`Takeout/${name}`, fixture(name)]))),
        file('timeline.json.gz', gzipSync(fixture('fit-locations.json'))),
    ]);

    expect(stats).toEqual({ ...noStats, read: 6, broken: 1, unsupported: 2, withoutPosition: 1 });
    expect(datasets.activity.length).toBe(4 + 6 + 3);
    expect(datasets.location_history.length).toBe(2 + 3 + 1);
    expect(datasets.location_history.activities).toHaveLength(1);
    // Files without anything to read yet are not remembered, so that a later version can read them.
    expect(files.map(({ contents }) => contents.length)).toEqual([5, 1]);
});

test('reads zips inside a zip, as in the export of Garmin', async () => {
    const inner = await zip('inner.zip', { 'ride.fit': fixture('ride.fit') });
    const { datasets, files, stats } = await importFiles([await zip('garmin.zip', {
        'DI_CONNECT/UploadedFiles_0-_Part1.zip': new Uint8Array(await inner.arrayBuffer()),
        'DI_CONNECT/damaged.zip': new Uint8Array([1, 2, 3]),
    })]);

    expect(stats).toEqual({ ...noStats, read: 1, broken: 1 });
    expect(datasets.activity.length).toBeGreaterThan(0);
    expect(files).toMatchObject([{ name: 'garmin.zip', contents: [expect.any(String)] }]);
});

test('the example can be read', async () => {
    const { datasets, stats } = await importFiles([file('example.zip', readFileSync('public/example.zip'))]);

    expect(stats).toEqual({ ...noStats, read: 12 });
    expect(Object.keys(datasets)).toEqual(['activity']);
});
