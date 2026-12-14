/**
 * @vitest-environment node
 */
import { createDrawings } from './drawing';
import { DEGREES } from './local/columns';

const ZOOM = 16;
const LAT = 65;
const LNG = 25.5;
const LNG_PER_PIXEL = 360 / (512 * 2 ** ZOOM);
const LAT_PER_PIXEL = LNG_PER_PIXEL * Math.cos((LAT * Math.PI) / 180);
const everything = { times: [-Infinity, Infinity], hiddenTypes: [], points: true, lines: true };
const onlyPoints = { ...everything, lines: false };
const onlyLines = { ...everything, points: false };

// Points are [pixels east, pixels north, activity index, seconds], by default ten seconds apart.
function draw(points, { activities = [{ id: 'a', type: 'Walking' }, { id: 'b', type: null }], ...options } = {}) {
    const drawings = createDrawings();
    const columns = {
        time: Float64Array.from(points, (p, i) => (p[3] ?? i * 10) * 1000),
        lat: Int32Array.from(points, (p) => Math.round((LAT + p[1] * LAT_PER_PIXEL) * DEGREES)),
        lng: Int32Array.from(points, (p) => Math.round((LNG + p[0] * LNG_PER_PIXEL) * DEGREES)),
        activity: Uint32Array.from(points, (p) => p[2] ?? 0),
    };
    const drawn = drawings.add({ dataset: { length: points.length, columns, activities }, ...options });
    const ask = (method) => (filter, args) => drawings[method]({ id: drawn.id, filter, ...args });
    return {
        drawings,
        drawn,
        find: (filter, zoom = ZOOM) => ask('findPoint')(filter, { lng: LNG, lat: LAT, zoom, radius: 10 }),
        lines: (filter = everything) => [...ask('getLines')(filter).widths],
        activity: (activityId, filter = everything) => ask('getActivity')(filter, { activityId }),
    };
}

const second = (found) => found && found.time / 1000;

test('gives positions as longitude, latitude and 0, and types by name', () => {
    const { drawn } = draw([[0, 0], [0, 0, 1]]);

    expect(drawn).toMatchObject({ length: 2, step: 1, detailed: null, typeNames: ['Walking', 'Other'] });
    expect([...drawn.positions]).toEqual([LNG, LAT, 0, LNG, LAT, 0]);
    expect([...drawn.times]).toEqual([0, 10000]);
    expect([...drawn.types]).toEqual([0, 1]);
});

describe('finding a point', () => {
    test('picks the nearest one within the radius', () => {
        expect(draw([[-7, 0], [3, 0, 1], [0, 9]]).find(onlyPoints)).toEqual({ type: 'Other', activityId: 'b', time: 10000 });
        expect(draw([[12, 0]]).find(onlyPoints)).toBeNull();
        expect(draw([]).find(everything)).toBeNull();
    });

    test('works at every distance from the cursor and zoom', () => {
        for (const zoom of [0, 2, 5, 9, 14, 19]) {
            const scale = 2 ** (ZOOM - zoom);
            expect(second(draw([[30 * scale, 0], [-6 * scale, 6 * scale], [0, 30 * scale]]).find(onlyPoints, zoom))).toBe(10);
        }
    });

    test('finds the closest end of a line, far from both', () => {
        const drawing = draw([[-25, 4], [15, 4]]);

        expect(second(drawing.find(onlyLines))).toBe(10);
        expect(drawing.find(onlyPoints)).toBeNull();
        expect(draw([[-25, 20], [15, 20]]).find(onlyLines)).toBeNull();
    });

    test('skips what is filtered out', () => {
        const drawing = draw([[0, 0], [4, 0, 1]]);

        expect(second(drawing.find({ ...onlyPoints, hiddenTypes: ['Walking'] }))).toBe(10);
        expect(second(drawing.find({ ...onlyPoints, times: [5000, Infinity] }))).toBe(10);
        expect(drawing.find({ ...everything, hiddenTypes: ['Walking', 'Other'] })).toBeNull();
    });
});

describe('lines', () => {
    test('join points that are close in place and time', () => {
        expect(draw([[0, 0], [10, 0], [500, 0], [510, 0, 0, 2000], [520, 0, 0, 2000]]).lines()).toEqual([1, 0, 0, 0]);
        expect(draw([[0, 0]]).lines()).toEqual([]);
        expect(draw([]).lines()).toEqual([]);
    });

    test('leave out hidden types at either end, and those that start outside the dates', () => {
        const { lines } = draw([[0, 0], [1, 0], [2, 0, 1], [3, 0, 1]]);

        expect(lines()).toEqual([1, 1, 1]);
        expect(lines({ ...everything, hiddenTypes: ['Other'] })).toEqual([1, 0, 0]);
        expect(lines({ ...everything, times: [10000, 10000] })).toEqual([0, 1, 0]);
    });

    test('reach further between thinned points, but not to another activity', () => {
        // 100 pixels is too far for points that are next to each other.
        const points = [[0, 0], [100, 0], [200, 0, 1], [210, 0, 1], [310, 0, 1]];

        expect(draw(points).lines()).toEqual([0, 0, 1, 0]);
        expect(draw(points, { step: 4, detailed: Uint8Array.of(0, 0, 0, 1, 1) }).lines()).toEqual([1, 0, 1, 0]);
    });
});

test('gives the points and lines of one activity, also when several have its id', () => {
    const activities = [{ id: 'a', type: 'Walking' }, { id: 'b', type: 'Running' }, { id: 'a', type: 'Running' }];
    const drawing = draw([[0, 0, 0], [1, 0, 2], [2, 0, 1]], { activities });
    const sizes = (result) => [result.points.length / 3, result.sources.length / 3, result.targets.length / 3];

    expect(sizes(drawing.activity('a'))).toEqual([2, 1, 1]);
    expect(sizes(drawing.activity('a', onlyPoints))).toEqual([2, 0, 0]);
    expect(sizes(drawing.activity('b'))).toEqual([1, 0, 0]);
    expect(sizes(drawing.activity('missing'))).toEqual([0, 0, 0]);
});

test('draws only the given rows', () => {
    const drawing = draw([[0, 0], [1, 0], [2, 0]], { rows: Uint32Array.of(0, 2), detailed: Uint8Array.of(0, 1), step: 2 });

    expect([...drawing.drawn.times]).toEqual([0, 20000]);
    expect([...drawing.drawn.detailed]).toEqual([0, 1]);
    expect(drawing.lines()).toEqual([1]);
});

test('answers with null about a drawing that was forgotten', () => {
    const { drawings, drawn, lines } = draw([[0, 0], [1, 0]]);
    const newer = drawings.add({ dataset: { length: 0, columns: { time: [], lat: [], lng: [], activity: [] }, activities: [] } });
    expect(lines()).toEqual([1]);
    drawings.forgetOlder({ id: newer.id });

    expect(drawings.getLines({ id: drawn.id, filter: everything })).toBeNull();
    expect(drawings.getLines({ id: newer.id, filter: everything })).not.toBeNull();
});
