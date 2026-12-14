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

const seconds = async (points) => (await points).map(({ timestamp }) => Date.parse(timestamp) / 1000);

test('answers as the API does when there is no data', async () => {
    const store = emptyStore();

    expect(await store.getDateRange({ source })).toEqual({ first_timestamp: null, last_timestamp: null });
    expect(await store.getTypes({ source })).toEqual([]);
    expect(await store.getCount({ source, maxPoints: 10 })).toEqual({ count: 0, step: 1 });
    expect(await store.getPoints({ source, maxPoints: 10, page: 1, limit: 10 })).toEqual([]);
});

test('gives points in the same form as the API', async () => {
    expect(await (await storeOf(datasetOf(1))).getPoints({ source, page: 1, limit: 10 })).toEqual([{
        id: 0,
        geojson: { type: 'Point', coordinates: [60, 25] },
        timestamp: '1970-01-01T00:00:00.000Z',
        type: 'Walking',
        activity_id: 'Walking',
    }]);
});

test('thins evenly to at most the given number of points', async () => {
    const store = await storeOf(datasetOf(10));

    expect(await store.getCount({ source, maxPoints: 4 })).toEqual({ count: 4, step: 3 });
    expect(await seconds(store.getPoints({ source, maxPoints: 4, page: 1, limit: 10 }))).toEqual([0, 3, 6, 9]);
    expect(await store.getCount({ source, maxPoints: 10 })).toEqual({ count: 10, step: 1 });
});

test('pages continue where the last one ended', async () => {
    const store = await storeOf(datasetOf(10));
    const page = (number, maxPoints) => seconds(store.getPoints({ source, maxPoints, page: number, limit: 2 }));

    expect(await Promise.all([page(1, 5), page(2, 5), page(3, 5), page(4, 5)])).toEqual([[0, 2], [4, 6], [8], []]);
    expect(await page(5, null)).toEqual([8, 9]);
});

test('an area includes its edges, and is thinned on its own', async () => {
    const store = await storeOf(datasetOf(10));
    const bounds = [25, 60.02, 25, 60.05];

    expect(await store.getCount({ source, bounds })).toEqual({ count: 4, step: 1 });
    expect(await seconds(store.getPoints({ source, bounds, page: 1, limit: 10 }))).toEqual([2, 3, 4, 5]);
    expect(await seconds(store.getPoints({ source, bounds, maxPoints: 2, page: 1, limit: 10 }))).toEqual([2, 4]);
    expect(await store.getCount({ source, bounds: [26, 60, 27, 61] })).toEqual({ count: 0, step: 1 });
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
    expect((await store.getCount({ source })).count).toBe(12);
    expect((await store.getDateRange({ source })).last_timestamp).toBe('1970-01-01T00:00:11.000Z');
    expect((await store.getCount({ source: 'location_history' })).count).toBe(0);
});

test('another tab or a later visit finds what was saved', async () => {
    const name = `test-${++databases}`;
    await add(createPointStore(createStorage(name)), { activity: datasetOf(3) });
    const later = createPointStore(createStorage(name));

    expect((await later.getCount({ source })).count).toBe(3);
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
    expect((await one.getCount({ source })).count).toBe(1);
});

test('a failed save leaves the points as they were', async () => {
    const storage = createStorage(`test-${++databases}`);
    const store = createPointStore(storage);
    await add(store, { activity: datasetOf(3) });
    vi.spyOn(storage, 'save').mockRejectedValue(new Error('disk full'));

    await expect(add(store, { activity: datasetOf(9) })).rejects.toThrow('disk full');
    expect((await store.getCount({ source })).count).toBe(3);
});

test('tries to read again after that failed', async () => {
    const storage = createStorage(`test-${++databases}`);
    const store = createPointStore(storage);
    await add(createPointStore(storage), { activity: datasetOf(3) });
    vi.spyOn(storage, 'readDataset').mockRejectedValueOnce(new Error('disk error'));

    await expect(store.getCount({ source })).rejects.toThrow('disk error');
    expect((await store.getCount({ source })).count).toBe(3);
});

test('deleting leaves nothing', async () => {
    const store = await storeOf(datasetOf(3));
    await store.deleteAll();

    expect((await store.getCount({ source })).count).toBe(0);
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
    await store.getCount({ source });
    store.openPreview({ activity: datasetOf(4) });

    expect((await store.getCount({ source })).count).toBe(4);
    expect((await store.getCount({ source: 'location_history' })).count).toBe(0);
    expect((await createPointStore(createStorage(name)).getCount({ source })).count).toBe(0);
    await store.closePreview();
    expect(await store.getStart({ preferredSource: source })).toBeNull();
});
