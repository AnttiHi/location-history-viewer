/**
 * @vitest-environment node
 */
import { createFitParser } from './fit';
import { createGpxParser } from './gpx';
import { createJsonParser } from './json';
import { createKmlParser } from './kml';
import { asSaved, expected, parse, parseText, pointsOf, readFixture } from './testFiles';

const PARSERS = { gpx: createGpxParser, kml: createKmlParser, fit: createFitParser, json: createJsonParser };
const parserOf = (name) => PARSERS[name.split('.').pop()];
// Those of TCX have their own tests, as the loader moves their positions.
const names = Object.keys(expected).filter((name) => parserOf(name));
const read = (name) => parse(parserOf(name), readFixture(name));

test.each(names.filter((name) => Array.isArray(expected[name])))('gives the same points as the loader for %s', async (name) => {
    const points = pointsOf((await read(name)).dataset);
    // The loader gives KML tracks no id, so they could not be told apart.
    const comparable = name.endsWith('.kml') ? points.map((point) => [...point.slice(0, 4), null]) : points;

    expect(comparable).toEqual(asSaved(expected[name]));
});

test.each(names.filter((name) => expected[name] === 'broken'))('throws for %s, as the loader does', async (name) => {
    const error = await read(name).then(() => null, (reason) => reason);

    expect(error).toBeInstanceOf(Error);
    // The import takes this for running out of memory, and would stop.
    expect(error).not.toBeInstanceOf(RangeError);
});

test.each(['run.gpx', 'places.kml', 'ride.fit', 'records.json', 'timeline.json', 'fit-locations.json'])(
    'the size of the pieces makes no difference for %s',
    async (name) => {
        const bytes = readFixture(name);
        const whole = await parse(parserOf(name), bytes);

        for (const size of [1, 7]) expect(await parse(parserOf(name), bytes, size)).toEqual(whole);
    },
);

describe('GPX', () => {
    test('reads workout values, also from extensions', async () => {
        const { columns } = (await read('run.gpx')).dataset;

        expect([...columns.heartRate.slice(0, 3)]).toEqual([131, 255, 140]);
        expect([columns.cadence[0], columns.speed[0], columns.altitude[0]]).toEqual([84, 275, (1000 + 12.4) * 5]);
    });

    test('makes an activity of each track, and leaves out those without times', async () => {
        const { dataset, withoutPosition } = await read('run.gpx');

        expect(withoutPosition).toBe(1);
        expect(dataset.activities).toEqual([
            expect.objectContaining({
                type: 'Running', start: Date.UTC(2024, 4, 1, 6), end: Date.UTC(2024, 4, 1, 6, 10, 0, 500), distance: null, laps: [],
            }),
            expect.objectContaining({ type: 'Other', id: '2024-05-02T06:00:00.250000' }),
        ]);
    });

    test.each([
        ['cycling', 'Biking'],
        ['Walking', 'Walking'],
        ['nordic_ski', 'Nordic ski'],
        ['9', 'Other'],
        ['constructor', 'Constructor'],
    ])('a track of type %s is %s', async (type, result) => {
        const { dataset } = await parseText(createGpxParser, (
            `<gpx><trk><type>${type}</type><trkpt lat="1" lon="2"><time>2024-05-01T06:00:00Z</time></trkpt></trk></gpx>`
        ));

        expect(dataset.activities[0].type).toBe(result);
    });
});

test('KML tracks are activities of their own, and placemarks one together', async () => {
    const { activities } = (await read('places.kml')).dataset;

    expect(activities.map(({ id, start, end }) => [id, end - start])).toEqual([
        ['2023-07-01T10:00:00', 30000],
        ['2023-07-02T10:00:00', 0],
        ['2023-07-03T07:00:00', 300000],
    ]);
});

describe('FIT', () => {
    test('reads the totals, laps and workout values', async () => {
        const { dataset } = await read('ride.fit');
        const start = Date.UTC(2024, 5, 1, 9);

        expect(dataset.activities).toEqual([{
            id: '2024-06-01T09:00:05', type: 'Biking', start, end: start + 15000,
            distance: 30.1, duration: 18, calories: 9, averageHeartRate: 114, maxHeartRate: 130,
            laps: [
                { start, duration: 10, distance: 20, calories: 5, averageHeartRate: 110, maxHeartRate: 130 },
                { start: start + 12000, duration: 8, distance: 10, calories: 3, averageHeartRate: 120, maxHeartRate: 125 },
            ],
        }]);
        expect([...dataset.columns.distance]).toEqual([10, 20.5, 30]);
        expect([...dataset.columns.altitude]).toEqual([1012 * 5, 1013 * 5, 1014 * 5]);
        expect([...dataset.columns.speed]).toEqual([525, 65535, 500]);
        expect([...dataset.columns.heartRate]).toEqual([100, 255, 120]);
        expect([...dataset.columns.cadence]).toEqual([80, 255, 82]);
    });

    test('prefers the fields for larger values', async () => {
        const { columns } = (await read('unusual.fit')).dataset;

        expect([columns.altitude[0], columns.speed[0]]).toEqual([1100 * 5, 7000]);
    });

    test('tells activities without a route from files that have none', async () => {
        expect((await read('indoor.fit')).withoutPosition).toBe(1);
        expect((await read('settings.fit')).withoutPosition).toBe(0);
    });

    test('a file that is cut off before its checksum is broken, and nothing else', async () => {
        const bytes = readFixture('unusual.fit');
        for (let length = 0; length < bytes.length - 2; length++) {
            const error = await parse(createFitParser, bytes.slice(0, length)).then(() => null, (reason) => reason);
            expect(error, `${length} bytes`).toBeInstanceOf(Error);
            expect(error, `${length} bytes`).not.toBeInstanceOf(RangeError);
        }
    });

    test('damaged bytes never look like a lack of memory', async () => {
        const bytes = readFixture('unusual.fit');
        for (let i = 12; i < bytes.length; i++) {
            for (const value of [0, 0x40, 0xff]) {
                const damaged = bytes.slice();
                damaged[i] = value;
                const error = await parse(createFitParser, damaged).then(() => null, (reason) => reason);
                expect(error, `byte ${i}`).not.toBeInstanceOf(RangeError);
            }
        }
    });
});

describe('JSON', () => {
    test.each([
        ['records.json', true],
        ['timeline.json', true],
        ['fit-locations.json', true],
        ['fit-heart-rate.json', false],
        ['other.json', false],
    ])('%s is recognised: %s', async (name, recognised) => {
        expect((await read(name)).recognised).toBe(recognised);
    });

    test('all points share one record, which is the same in every file', async () => {
        const [one, two] = [await read('records.json'), await read('timeline.json')];

        expect(one.dataset.activities).toHaveLength(1);
        expect(one.dataset.activities).toEqual(two.dataset.activities);
    });

    test('repairs positions that were too large for a number, and leaves out wrong ones', async () => {
        const { dataset } = await parseText(createJsonParser, JSON.stringify({ locations: [
            { latitudeE7: 2 ** 32 - 338500000, longitudeE7: 2 ** 32 - 1512000000, timestampMs: '1' },
            { latitudeE7: 950000000, longitudeE7: 0, timestampMs: '2' },
        ] }));

        expect(pointsOf(dataset)).toEqual([[-33.85, -151.2, 1, 'Other', null]]);
    });
});
