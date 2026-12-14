import { DatasetBuilder } from './columns';
import { createPointStore } from './pointStore';

const source = 'activity';

// Points one second apart, going north from 60 degrees.
function datasetOf(count, { type = 'Walking', id = type, from = 0 } = {}) {
    const builder = new DatasetBuilder();
    builder.activities.push({ id, type, start: 0, end: 1, distance: 1 });
    for (let i = from; i < from + count; i++) builder.addPoint(i * 1000, 60 + i / 100, 25, 0, {});
    return builder.finish();
}

function storeOf(...datasets) {
    const store = createPointStore();
    datasets.forEach((activity) => store.add({ activity }));
    return store;
}

const seconds = (points) => points.map(({ timestamp }) => Date.parse(timestamp) / 1000);

test('answers as the API does when there is no data', () => {
    const store = createPointStore();

    expect(store.getDateRange({ source })).toEqual({ first_timestamp: null, last_timestamp: null });
    expect(store.getTypes({ source })).toEqual([]);
    expect(store.getCount({ source, maxPoints: 10 })).toEqual({ count: 0, step: 1 });
    expect(store.getPoints({ source, maxPoints: 10, page: 1, limit: 10 })).toEqual([]);
});

test('gives points in the same form as the API', () => {
    expect(storeOf(datasetOf(1)).getPoints({ source, page: 1, limit: 10 })).toEqual([{
        id: 0,
        geojson: { type: 'Point', coordinates: [60, 25] },
        timestamp: '1970-01-01T00:00:00.000Z',
        type: 'Walking',
        activity_id: 'Walking',
    }]);
});

test('thins evenly to at most the given number of points', () => {
    const store = storeOf(datasetOf(10));

    expect(store.getCount({ source, maxPoints: 4 })).toEqual({ count: 4, step: 3 });
    expect(seconds(store.getPoints({ source, maxPoints: 4, page: 1, limit: 10 }))).toEqual([0, 3, 6, 9]);
    expect(store.getCount({ source, maxPoints: 10 })).toEqual({ count: 10, step: 1 });
});

test('pages continue where the last one ended', () => {
    const store = storeOf(datasetOf(10));
    const page = (number, maxPoints) => seconds(store.getPoints({ source, maxPoints, page: number, limit: 2 }));

    expect([page(1, 5), page(2, 5), page(3, 5), page(4, 5)]).toEqual([[0, 2], [4, 6], [8], []]);
    expect(page(5, null)).toEqual([8, 9]);
});

test('an area includes its edges, and is thinned on its own', () => {
    const store = storeOf(datasetOf(10));
    const bounds = [25, 60.02, 25, 60.05];

    expect(store.getCount({ source, bounds })).toEqual({ count: 4, step: 1 });
    expect(seconds(store.getPoints({ source, bounds, page: 1, limit: 10 }))).toEqual([2, 3, 4, 5]);
    expect(seconds(store.getPoints({ source, bounds, maxPoints: 2, page: 1, limit: 10 }))).toEqual([2, 4]);
    expect(store.getCount({ source, bounds: [26, 60, 27, 61] })).toEqual({ count: 0, step: 1 });
});

test('counts types, the largest first and then by name', () => {
    const store = storeOf(
        datasetOf(1, { type: 'Running' }),
        datasetOf(2, { type: 'Walking', from: 10 }),
        datasetOf(1, { type: 'Biking', from: 20 }),
        datasetOf(3, { type: 'Walking', id: 'another walk', from: 30 })
    );

    expect(store.getTypes({ source })).toEqual([
        { type: 'Walking', count: 5 },
        { type: 'Biking', count: 1 },
        { type: 'Running', count: 1 },
    ]);
});

test('adding says how many points were new, and keeps sources apart', () => {
    const store = createPointStore();

    expect(store.add({ activity: datasetOf(10) })).toEqual({ added: 10 });
    expect(store.add({ activity: datasetOf(12) })).toEqual({ added: 2 });
    expect(store.add({ activity: datasetOf(12) })).toEqual({ added: 0 });
    expect(store.getCount({ source }).count).toBe(12);
    expect(store.getDateRange({ source }).last_timestamp).toBe('1970-01-01T00:00:11.000Z');
    expect(store.getCount({ source: 'location_history' }).count).toBe(0);
});
