import { DatasetBuilder, MISSING, mergeDatasets } from './columns';

const walk = { id: 'a', type: 'Walking', start: 0, end: 10, distance: 5 };

// Points are [time, lat, workout values, index of the activity].
function build(points, activities = [walk]) {
    const builder = new DatasetBuilder();
    builder.activities.push(...activities);
    for (const [time, lat, workout = {}, activity = 0] of points) builder.addPoint(time, lat, 25, activity, workout);
    return builder.finish();
}

test('sorts points and keeps one of those with the same time and position', () => {
    const { length, columns } = build([[3, 60], [1, 61], [3, 60], [3, 59], [1, 61]]);

    expect(length).toBe(3);
    expect([...columns.time]).toEqual([1, 3, 3]);
    expect([...columns.lat]).toEqual([61e7, 59e7, 60e7]);
});

test('fills missing workout values from the duplicates, and keeps those that are there', () => {
    const { columns } = build([
        [1, 60, { distance: 0 }],
        [1, 60, { distance: 7, heartRate: 120 }],
        [1, 60, { heartRate: 99, cadence: 0 }],
    ]);

    expect(columns.distance[0]).toBe(0);
    expect(columns.heartRate[0]).toBe(120);
    expect(columns.cadence[0]).toBe(0);
    expect(columns.speed[0]).toBe(MISSING.speed);
});

test('values too large for a column do not turn into "missing"', () => {
    const { columns } = build([[1, 60, { heartRate: 300, altitude: 99999, speed: 9999, cadence: 255 }]]);

    expect([columns.heartRate[0], columns.altitude[0], columns.speed[0], columns.cadence[0]]).toEqual([254, 65534, 65534, 254]);
});

test('merging a dataset with itself adds nothing', () => {
    const points = [[1, 60], [2, 61]];
    const merged = mergeDatasets([build(points), build(points)]);

    expect(merged.length).toBe(2);
    expect(merged.activities).toEqual([walk]);
});

test('points follow their activity when merging', () => {
    const run = { ...walk, id: 'b', type: 'Running' };
    const { columns, activities } = mergeDatasets([build([[2, 60]]), build([[1, 60], [3, 60, {}, 1]], [run, walk])]);

    expect([...columns.activity].map((index) => activities[index].id)).toEqual(['b', 'a', 'a']);
});

test('activities that differ only in distance are kept apart', () => {
    const { activities } = build([[1, 60], [2, 60, {}, 1]], [walk, { ...walk, distance: 6 }]);

    expect(activities).toHaveLength(2);
});

test('works across the pieces that points are collected in', () => {
    const builder = new DatasetBuilder();
    builder.activities.push(walk);
    for (let i = 0; i < 250003; i++) builder.addPoint(250003 - i, 60, 25, 0, {});
    const { length, columns } = builder.finish();

    expect(length).toBe(250003);
    expect([columns.time[0], columns.time[250002]]).toEqual([1, 250003]);
});

test('rolls back to where a broken file started', () => {
    const builder = new DatasetBuilder();
    builder.activities.push(walk);
    builder.addPoint(1, 60, 25, 0, {});
    const mark = builder.mark();
    builder.activities.push({ ...walk, id: 'broken' });
    builder.addPoint(2, 60, 25, 1, { heartRate: 100 });
    builder.rollBack(mark);
    builder.addPoint(3, 60, 25, 0, {});
    const { columns, activities } = builder.finish();

    expect([...columns.time]).toEqual([1, 3]);
    expect(columns.heartRate[1]).toBe(MISSING.heartRate);
    expect(activities).toEqual([walk]);
});
