/**
 * @vitest-environment node
 */
import { readFileSync } from 'node:fs';
import { DatasetBuilder, MISSING } from './columns';
import { createTcxParser } from './tcx';

const readFixture = (name) => new Uint8Array(readFileSync(`src/data/local/fixtures/${name}`));
// Saved from the Python loader by loader/save_expected.py.
const expected = JSON.parse(readFileSync('src/data/local/fixtures/expected.json', 'utf8'));

function parse(bytes, pieceSize = bytes.length) {
    const builder = new DatasetBuilder();
    const parser = createTcxParser(builder);
    for (let i = 0; i < bytes.length; i += pieceSize) parser.write(bytes.subarray(i, i + pieceSize));
    return { ...parser.end(), dataset: builder.finish() };
}

const pointsOf = ({ length, columns: { time, lat, lng, activity }, activities }) => (
    Array.from({ length }, (_, i) => [lat[i] / 1e7, lng[i] / 1e7, time[i], activities[activity[i]].type, activities[activity[i]].id])
);

// When the time is written before the position, the loader gives each point the position of the
// one before it in the activity. This does the same to correct points, to compare the rest.
const withLoaderPositions = (points) => points.map((point, i) => {
    const previous = points[i - 1];
    const sameActivity = previous && previous[3] === point[3] && previous[4] === point[4];
    return sameActivity ? [previous[0], previous[1], ...point.slice(2)] : point;
});

test('gives the same points as the loader', () => {
    expect(expected['every-field.tcx']).toHaveLength(4);
    expect(pointsOf(parse(readFixture('every-field.tcx')).dataset)).toEqual(expected['every-field.tcx']);
    expect(pointsOf(parse(readFixture('no-route.tcx')).dataset)).toEqual(expected['no-route.tcx']);
});

test('gives the same points as the loader, except that each has its own position', () => {
    const points = pointsOf(parse(readFixture('google.tcx')).dataset);

    expect(withLoaderPositions(points)).toEqual(expected['google.tcx']);
    expect(points.filter((point) => point[3] === 'Walking').map(([lat]) => lat)).toEqual([
        60.1,
        60.1001,
        60.1001, // has no position, so it keeps the one before
        60.1003, // has two, so the first is used
        60.1004,
    ]);
});

test.each(['cut-off.tcx', 'bad-position.tcx', 'bad-time.tcx'])('throws for %s, as the loader does', (name) => {
    expect(expected[name]).toBeNull();
    expect(() => parse(readFixture(name))).toThrow();
});

test('the size of the pieces makes no difference', () => {
    const bytes = readFixture('google.tcx');

    expect(parse(bytes, 1)).toEqual(parse(bytes));
});

test('reads the totals and laps of an activity', () => {
    const { dataset } = parse(readFixture('every-field.tcx'));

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

test('reads the workout values of points', () => {
    const { columns } = parse(readFixture('every-field.tcx')).dataset;

    expect([...columns.distance]).toEqual([0, 100, 110.5, 400]);
    expect([...columns.altitude]).toEqual([42.6, 43, 43, 44].map((metres) => Math.round((metres + 1000) * 5)));
    expect([...columns.heartRate]).toEqual([100, 140, 150, 171]);
    expect([...columns.speed]).toEqual([0, 325, 300, 350]);
    expect([...columns.cadence]).toEqual([0, 81, 82, 83]);
});

test('marks what the file does not have as missing', () => {
    const { columns, activities } = parse(readFixture('google.tcx')).dataset;

    expect(activities[0]).toMatchObject({ distance: 52.5, calories: 3.25, averageHeartRate: null, maxHeartRate: null });
    expect(columns.heartRate[0]).toBe(MISSING.heartRate);
    expect(columns.speed[0]).toBe(MISSING.speed);
    expect(columns.cadence[0]).toBe(MISSING.cadence);
    expect(columns.altitude[2]).toBe(MISSING.altitude);
});

test('leaves out activities without a route, and tells apart those with the same id', () => {
    const { dataset, withoutPosition } = parse(readFixture('google.tcx'));

    expect(withoutPosition).toBe(1);
    expect(dataset.activities.map(({ id, type }) => [id, type])).toEqual([
        ['2024-03-01T10:00:00.000Z', 'Walking'],
        ['2024-03-01T10:00:00.000Z', 'Biking'],
    ]);
});

test('skips points without a time, and activities that have no other points', () => {
    const point = (time) => `<Trackpoint>${time}<Position><LatitudeDegrees>60</LatitudeDegrees><LongitudeDegrees>25</LongitudeDegrees></Position></Trackpoint>`;
    const activity = (id, points) => `<Activity Sport="Walking"><Id>${id}</Id><Lap><Track>${points}</Track></Lap></Activity>`;
    const { dataset } = parse(new TextEncoder().encode(
        `<a>${activity('a', point(''))}${activity('b', point('') + point('<Time>2024-05-01T10:00:00Z</Time>'))}</a>`
    ));

    expect(pointsOf(dataset)).toEqual([[60, 25, Date.UTC(2024, 4, 1, 10), 'Walking', 'b']]);
    expect(dataset.activities).toHaveLength(1);
});
