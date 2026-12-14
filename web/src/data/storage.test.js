/**
 * @vitest-environment node
 */
import { Buffer } from 'node:buffer';
import 'fake-indexeddb/auto';
import { openDB } from 'idb';
import { CHUNK_POINTS, DatasetBuilder } from './columns';
import { createStorage } from './storage';

const source = 'activity';
const walk = { id: 'a', type: 'Walking', start: 0, end: 10, distance: 5, laps: [{ start: 0, duration: 10 }] };
let name;
let databases = 0;

beforeEach(() => { name = `storage-${++databases}`; });

function datasetOf(count, activities = [walk]) {
    const builder = new DatasetBuilder();
    builder.activities.push(...activities);
    for (let i = 0; i < count; i++) builder.addPoint(i * 1000, 60, 25 + i / 1e7, activities.length - 1, { distance: i, heartRate: i % 200 });
    return builder.finish();
}

const file = (key, contents) => ({ key, name: `${key}.zip`, size: 1, contents });
const save = (storage, dataset, replaces = null, files = []) => storage.save({ changes: [{ source, dataset, replaces }], files });

test('gives back every column and activity, across pieces', async () => {
    const dataset = datasetOf(CHUNK_POINTS + 3);
    expect(await save(createStorage(name), dataset)).toBe(true);

    const { revision, ...read } = await createStorage(name).readDataset(source, { workout: true });
    expect(revision).toEqual(expect.any(String));
    expect(read.length).toBe(dataset.length);
    expect(read.activities).toEqual([walk]);
    for (const column in dataset.columns) {
        // Comparing the bytes, as it is much faster for this many.
        expect(Buffer.compare(Buffer.from(read.columns[column].buffer), Buffer.from(dataset.columns[column].buffer)), column).toBe(0);
    }
});

test('reads workout columns only when asked', async () => {
    const storage = createStorage(name);
    await save(storage, datasetOf(2));

    expect(Object.keys((await storage.readDataset(source)).columns)).toEqual(['time', 'lat', 'lng', 'activity']);
});

test('refuses to replace points that changed after they were read', async () => {
    const storage = createStorage(name);
    await save(storage, datasetOf(2));
    const { revision } = await storage.readDataset(source);

    expect(await save(storage, datasetOf(9), null, [file('late', ['x'])])).toBe(false);
    expect((await storage.readDataset(source)).length).toBe(2);
    expect(await storage.readKnownKeys()).toEqual([]);

    const run = { ...walk, id: 'b' };
    expect(await save(storage, datasetOf(9, [walk, run]), revision)).toBe(true);
    expect(await storage.readDataset(source)).toMatchObject({ length: 9, activities: [walk, run] });
    expect(await save(storage, datasetOf(10), revision)).toBe(false);
});

test('a save that fails on the way changes nothing', async () => {
    const storage = createStorage(name);
    await save(storage, datasetOf(2), null, [file('first', ['x'])]);
    const { revision } = await storage.readDataset(source);
    // Functions cannot be saved, and the points come before the files.
    const broken = { ...file('second', ['y']), name: () => {} };

    await expect(save(storage, datasetOf(9), revision, [broken])).rejects.toMatchObject({ name: 'DataCloneError' });
    expect(await storage.readDataset(source)).toMatchObject({ length: 2, revision });
    expect(await storage.readKnownKeys()).toEqual(['x']);
});

test('remembers what was read from each file, also over several imports', async () => {
    const storage = createStorage(name);
    await storage.save({ changes: [], files: [file('a', ['x', 'y'])] });
    await storage.save({ changes: [], files: [file('a', ['y', 'z']), file('b', ['w'])] });

    expect((await storage.readKnownKeys()).sort()).toEqual(['w', 'x', 'y', 'z']);
});

test('sums up what is saved, and deletes it', async () => {
    const storage = createStorage(name);
    await save(storage, datasetOf(2), null, [file('a', ['x'])]);

    expect(await storage.readSummary()).toEqual({
        points: 2, activities: 1, bytes: 60, files: [{ name: 'a.zip', size: 1, importedAt: expect.any(Number) }],
    });
    await storage.clear();
    expect(await storage.readSummary()).toEqual({ points: 0, activities: 0, bytes: 0, files: [] });
    expect(await storage.readDataset(source)).toMatchObject({ length: 0, activities: [], revision: null });
    expect(await storage.readKnownKeys()).toEqual([]);
});

test('lets a newer version of the app change the format, and then says that this one is too old', async () => {
    const storage = createStorage(name);
    await save(storage, datasetOf(2));
    const newer = await openDB(name, 99);

    await expect(storage.readDataset(source)).rejects.toMatchObject({ name: 'VersionError' });
    newer.close();
});
