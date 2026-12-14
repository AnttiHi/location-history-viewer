/**
 * @vitest-environment node
 */
import { MISSING } from '../columns';
import { createTcxParser } from './tcx';
import { expected, parse as parseWith, pointsOf, readFixture } from './testFiles';

const parse = (bytes, pieceSize) => parseWith(createTcxParser, bytes, pieceSize);

// When the time is written before the position, the loader gives each point the position of the
// one before it in the activity. This does the same to correct points, to compare the rest.
const withLoaderPositions = (points) => points.map((point, i) => {
    const previous = points[i - 1];
    const sameActivity = previous && previous[3] === point[3] && previous[4] === point[4];
    return sameActivity ? [previous[0], previous[1], ...point.slice(2)] : point;
});

test('gives the same points as the loader', async () => {
    expect(expected['every-field.tcx']).toHaveLength(4);
    expect(pointsOf((await parse(readFixture('every-field.tcx'))).dataset)).toEqual(expected['every-field.tcx']);
    expect(pointsOf((await parse(readFixture('no-route.tcx'))).dataset)).toEqual(expected['no-route.tcx']);
});

test('gives the same points as the loader, except that each has its own position', async () => {
    const points = pointsOf((await parse(readFixture('google.tcx'))).dataset);

    expect(withLoaderPositions(points)).toEqual(expected['google.tcx']);
    expect(points.filter((point) => point[3] === 'Walking').map(([lat]) => lat)).toEqual([
        60.1,
        60.1001,
        60.1001, // has no position, so it keeps the one before
        60.1003, // has two, so the first is used
        60.1004,
    ]);
});

test.each(['cut-off.tcx', 'bad-position.tcx', 'bad-time.tcx'])('throws for %s, as the loader does', async (name) => {
    expect(expected[name]).toBe('broken');
    await expect(parse(readFixture(name))).rejects.toThrow();
});

test('the size of the pieces makes no difference', async () => {
    const bytes = readFixture('google.tcx');

    expect(await parse(bytes, 1)).toEqual(await parse(bytes));
});

test('reads the totals and laps of an activity', async () => {
    const { dataset } = await parse(readFixture('every-field.tcx'));

    expect(dataset.activities).toEqual([{
        id: 'Run & rest',
        type: 'Running',
        start: Date.UTC(2024, 3, 1, 8),
        end: Date.UTC(2024, 3, 1, 8, 11, 30),
        distance: 400,
        duration: 120,
        calories: 40,
        averageHeartRate: 150, // 30 s at 120 and 90 s at 160
        maxHeartRate: 171,
        laps: [
            { start: Date.UTC(2024, 3, 1, 8), duration: 30, distance: 100, calories: 10, averageHeartRate: 120, maxHeartRate: 140 },
            { start: Date.UTC(2024, 3, 1, 8, 10), duration: 90, distance: 300, calories: 30, averageHeartRate: 160, maxHeartRate: 171 },
        ],
    }]);
});

test('reads the workout values of points', async () => {
    const { columns } = (await parse(readFixture('every-field.tcx'))).dataset;

    expect([...columns.distance]).toEqual([0, 100, 110.5, 400]);
    expect([...columns.altitude]).toEqual([42.6, 43, 43, 44].map((metres) => Math.round((metres + 1000) * 5)));
    expect([...columns.heartRate]).toEqual([100, 140, 150, 171]);
    expect([...columns.speed]).toEqual([0, 325, 300, 350]);
    expect([...columns.cadence]).toEqual([0, 81, 82, 83]);
});

test('marks what the file does not have as missing', async () => {
    const { columns, activities } = (await parse(readFixture('google.tcx'))).dataset;

    expect(activities[0]).toMatchObject({ distance: 52.5, calories: 3.25, averageHeartRate: null, maxHeartRate: null });
    expect(columns.heartRate[0]).toBe(MISSING.heartRate);
    expect(columns.speed[0]).toBe(MISSING.speed);
    expect(columns.cadence[0]).toBe(MISSING.cadence);
    expect(columns.altitude[2]).toBe(MISSING.altitude);
});

test('leaves out activities without a route, and tells apart those with the same id', async () => {
    const { dataset, withoutPosition } = await parse(readFixture('google.tcx'));

    expect(withoutPosition).toBe(1);
    expect(dataset.activities.map(({ id, type }) => [id, type])).toEqual([
        ['2024-03-01T10:00:00.000Z', 'Walking'],
        ['2024-03-01T10:00:00.000Z', 'Biking'],
    ]);
});

test('skips points without a time, and activities that have no other points', async () => {
    const point = (time) => `<Trackpoint>${time}<Position><LatitudeDegrees>60</LatitudeDegrees><LongitudeDegrees>25</LongitudeDegrees></Position></Trackpoint>`;
    const activity = (id, points) => `<Activity Sport="Walking"><Id>${id}</Id><Lap><Track>${points}</Track></Lap></Activity>`;
    const { dataset } = await parse(new TextEncoder().encode(
        `<a>${activity('a', point(''))}${activity('b', point('') + point('<Time>2024-05-01T10:00:00Z</Time>'))}</a>`
    ));

    expect(pointsOf(dataset)).toEqual([[60, 25, Date.UTC(2024, 4, 1, 10), 'Walking', 'b']]);
    expect(dataset.activities).toHaveLength(1);
});
