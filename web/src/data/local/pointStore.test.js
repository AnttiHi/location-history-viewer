/**
 * @vitest-environment node
 */
import 'fake-indexeddb/auto';
import { DatasetBuilder } from './columns';
import { createPointStore } from './pointStore';
import { createStorage } from './storage';

const source = 'activity';
let databases = 0;
const emptyStore = () => createPointStore(createStorage(`test-${++databases}`));

// Points one second apart, going north from 60 degrees.
function datasetOf(count, { type = 'Walking', id = type, from = 0 } = {}) {
    const builder = new DatasetBuilder();
    builder.activities.push({ id, type, start: 0, end: 1, distance: 1 });
    for (let i = from; i < from + count; i++) builder.addPoint(i * 1000, 60 + i / 100, 25, 0, {});
    return builder.finish();
}

const add = (store, datasets) => store.add({ datasets, files: [] });

async function storeOf(...datasets) {
    const store = emptyStore();
    for (const activity of datasets) await add(store, { activity });
    return store;
}

const seconds = async (drawing) => [...(await drawing).times].map((time) => time / 1000);
const countOf = async (store, from = source) => (await store.getDrawing({ source: from })).length;

test('answers when there is no data', async () => {
    const store = emptyStore();

    expect(await store.getDateRange({ source })).toEqual({ first_timestamp: null, last_timestamp: null });
    expect(await store.getTypes({ source })).toEqual([]);
    expect(await store.getDrawing({ source, maxPoints: 10 })).toMatchObject({ length: 0, step: 1 });
});

test('thins evenly to at most the given number of points', async () => {
    const store = await storeOf(datasetOf(10));
    const thinned = await store.getDrawing({ source, maxPoints: 4 });

    expect(thinned).toMatchObject({ length: 4, step: 3 });
    expect(await seconds(thinned)).toEqual([0, 3, 6, 9]);
    expect(await store.getDrawing({ source, maxPoints: 10 })).toMatchObject({ length: 10, step: 1 });
    expect(await store.getDrawing({ source })).toMatchObject({ length: 10, step: 1 });
});

test('keeps every point of an area, including its edges', async () => {
    const store = await storeOf(datasetOf(10));
    const drawing = await store.getDrawing({ source, maxPoints: 4, area: [25, 60.01, 25, 60.04] });

    expect(await seconds(drawing)).toEqual([0, 1, 2, 3, 4, 6, 9]);
    expect([...drawing.detailed]).toEqual([0, 1, 1, 1, 1, 0, 0]);
});

test('finds the first area with few enough points', async () => {
    const store = await storeOf(datasetOf(10));
    const areas = [[25, 60, 25, 61], [25, 60.02, 25, 60.05]];

    expect(await store.findArea({ source, areas, maxPoints: 10 })).toEqual(areas[0]);
    expect(await store.findArea({ source, areas, maxPoints: 4 })).toEqual(areas[1]);
    expect(await store.findArea({ source, areas, maxPoints: 3 })).toBeNull();
});

test('counts types, the largest first and then by name', async () => {
    const store = await storeOf(
        datasetOf(1, { type: 'Running' }),
        datasetOf(2, { type: 'Walking', from: 10 }),
        datasetOf(1, { type: 'Biking', from: 20 }),
        datasetOf(3, { type: 'Walking', id: 'another walk', from: 30 })
    );

    expect(await store.getTypes({ source })).toEqual([
        { type: 'Walking', count: 5 },
        { type: 'Biking', count: 1 },
        { type: 'Running', count: 1 },
    ]);
});

test('adding says how many points were new, and keeps sources apart', async () => {
    const store = emptyStore();

    expect(await add(store, { activity: datasetOf(10) })).toEqual({ added: 10 });
    expect(await add(store, { activity: datasetOf(12) })).toEqual({ added: 2 });
    expect(await add(store, { activity: datasetOf(12) })).toEqual({ added: 0 });
    expect(await countOf(store)).toBe(12);
    expect((await store.getDateRange({ source })).last_timestamp).toBe('1970-01-01T00:00:11.000Z');
    expect(await countOf(store, 'location_history')).toBe(0);
});

test('another tab or a later visit finds what was saved', async () => {
    const name = `test-${++databases}`;
    await add(createPointStore(createStorage(name)), { activity: datasetOf(3) });
    const later = createPointStore(createStorage(name));

    expect(await countOf(later)).toBe(3);
    expect(await later.getTypes({ source })).toEqual([{ type: 'Walking', count: 3 }]);
});

test('importing in two tabs at once keeps the points of both', async () => {
    const name = `test-${++databases}`;
    const [one, two] = [createPointStore(createStorage(name)), createPointStore(createStorage(name))];
    const run = datasetOf(2, { type: 'Running', from: 10 });

    const results = await Promise.all([add(one, { activity: datasetOf(3) }), add(two, { activity: run })]);

    expect(results).toEqual([{ added: 3 }, { added: 2 }]);
    const later = createPointStore(createStorage(name));
    expect(await later.getTypes({ source })).toEqual([{ type: 'Walking', count: 3 }, { type: 'Running', count: 2 }]);
});

test('a tab that still has deleted points does not bring them back', async () => {
    const name = `test-${++databases}`;
    const [one, two] = [createPointStore(createStorage(name)), createPointStore(createStorage(name))];
    await add(one, { activity: datasetOf(3) });
    await two.deleteAll();

    expect(await add(one, { activity: datasetOf(1, { from: 10 }) })).toEqual({ added: 1 });
    expect(await countOf(one)).toBe(1);
});

test('a failed save leaves the points as they were', async () => {
    const storage = createStorage(`test-${++databases}`);
    const store = createPointStore(storage);
    await add(store, { activity: datasetOf(3) });
    vi.spyOn(storage, 'save').mockRejectedValue(new Error('disk full'));

    await expect(add(store, { activity: datasetOf(9) })).rejects.toThrow('disk full');
    expect(await countOf(store)).toBe(3);
});

test('tries to read again after that failed', async () => {
    const storage = createStorage(`test-${++databases}`);
    const store = createPointStore(storage);
    await add(createPointStore(storage), { activity: datasetOf(3) });
    vi.spyOn(storage, 'readDataset').mockRejectedValueOnce(new Error('disk error'));

    await expect(store.getDrawing({ source })).rejects.toThrow('disk error');
    expect(await countOf(store)).toBe(3);
});

test('deleting leaves nothing', async () => {
    const store = await storeOf(datasetOf(3));
    await store.deleteAll();

    expect(await countOf(store)).toBe(0);
    expect(await store.getSummary()).toMatchObject({ points: 0, files: [] });
});

describe('where to start', () => {
    const history = (...points) => {
        const builder = new DatasetBuilder();
        builder.activities.push({ id: null, type: null, start: null, end: null, distance: null });
        for (const [hours, lat, lng] of points) builder.addPoint(hours * 3600000, lat, lng, 0, {});
        return builder.finish();
    };

    test('is nowhere without data', async () => {
        expect(await emptyStore().getStart({ preferredSource: source })).toBeNull();
    });

    test('is around the latest activity', async () => {
        const store = await storeOf(datasetOf(5), datasetOf(3, { type: 'Running', from: 10 }));

        expect(await store.getStart({ preferredSource: source })).toEqual({ source, bounds: [25, 60.1, 25, 60.12] });
    });

    test('is around the last day of location history, also when activities are preferred but there are none', async () => {
        const store = emptyStore();
        await add(store, { location_history: history([0, 10, 10], [30, 60, 24], [50, 61, 25]) });

        const expected = { source: 'location_history', bounds: [24, 60, 25, 61] };
        expect(await store.getStart({ preferredSource: 'location_history' })).toEqual(expected);
        expect(await store.getStart({ preferredSource: source })).toEqual(expected);
    });
});

test('a preview is shown until closed, and never saved', async () => {
    const name = `test-${++databases}`;
    const store = createPointStore(createStorage(name));
    await store.getDrawing({ source });
    store.openPreview({ activity: datasetOf(4) });

    expect(await countOf(store)).toBe(4);
    expect(await countOf(store, 'location_history')).toBe(0);
    expect(await countOf(createPointStore(createStorage(name)))).toBe(0);
    await store.closePreview();
    expect(await store.getStart({ preferredSource: source })).toBeNull();
});
