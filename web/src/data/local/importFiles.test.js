/**
 * @vitest-environment node
 */
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { BlobWriter, Uint8ArrayReader, ZipWriter } from '@zip.js/zip.js';
import { importFiles } from './importFiles';

const fixture = (name) => new Uint8Array(readFileSync(`src/data/local/fixtures/${name}`));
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
    expect(alone.stats).toEqual({ read: 1, broken: 0, unsupported: 0, withoutPosition: 1 });
    expect(await importFiles([file('a.TCX.gz', gzipSync(google))])).toEqual(alone);
    expect(await importFiles([await zip('takeout.zip', { 'Takeout/Fit/Activities/a.tcx': google })])).toEqual(alone);
    expect(await importFiles([await zip('takeout.zip', { 'a.tcx.gz': gzipSync(google) })])).toEqual(alone);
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

    expect(stats).toEqual({ read: 2, broken: 4, unsupported: 1, withoutPosition: 1 });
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
    expect(stats).toEqual({ read: 1, broken: 0, unsupported: 2, withoutPosition: 1 });
});

test('reports progress, ending with sorting', async () => {
    const progress = [];
    await importFiles([file('a.tcx', fixture('google.tcx'))], (value) => progress.push(value));

    expect(progress[0]).toMatchObject({ stage: 'reading', done: 1 });
    expect(progress.at(-1)).toEqual({ stage: 'sorting', done: 1, points: 7 });
});
