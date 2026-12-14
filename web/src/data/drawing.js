// What the map draws is kept as number arrays, as objects for millions of points take too much memory.
// The map gets positions to draw, and asks here for lines and for what is under the cursor.
import { DEGREES } from "./local/columns";
import { getBearing } from "../utils/functions/getBearing";
import { hslToRgb } from "../utils/functions/hslToRgb";

// Neighbouring points are joined by a line when they are closer than this, in degrees and milliseconds.
const MAX_DISTANCE = 0.0005;
const MAX_TIME = 1000000;
const CELL_SIZE = 0.002;
// Anything this close to the cursor looks the same on screen, so there is no need to search further.
const CLOSE_ENOUGH_PIXELS = 1;
const BEARING_COLORS = Array.from({ length: 360 }, (_, degrees) => hslToRgb(degrees, 40, 50));

const cellOf = (degrees) => Math.floor(degrees / CELL_SIZE);

// Distance from the origin to a line segment, and how far along the segment the closest point is.
function distanceToSegment(ax, ay, bx, by) {
    const dx = bx - ax;
    const dy = by - ay;
    const lengthSquared = dx * dx + dy * dy;
    const t = lengthSquared === 0 ? 0 : Math.min(1, Math.max(0, -(ax * dx + ay * dy) / lengthSquared));
    return { distance: Math.hypot(ax + t * dx, ay + t * dy), t };
}

// Draws the given rows of a dataset, or all of them. With thinned points, step is how many there were for
// each one left, and detailed has 1 for the points in an area where none were left out.
//
// A filter is { times: [from, to], hiddenTypes: [], points, lines }, where the last two tell what is shown.
function createDrawing({ dataset, rows = null, detailed = null, step = 1 }) {
    const { columns: { time, lat, lng, activity }, activities } = dataset;
    const length = rows ? rows.length : dataset.length;
    const rowOf = rows ? (i) => rows[i] : (i) => i;
    const lngOf = (i) => lng[rowOf(i)] / DEGREES;
    const latOf = (i) => lat[rowOf(i)] / DEGREES;
    const typeNames = [...new Set(activities.map(({ type }) => type || "Other"))];
    const typeOf = activities.map(({ type }) => typeNames.indexOf(type || "Other"));
    let grid = null;

    function createFilter({ times: [from, to], hiddenTypes }) {
        const hidden = new Set(hiddenTypes);
        const isHidden = activities.map(({ type }) => hidden.has(type || "Other"));
        const isInTime = (row) => time[row] >= from && time[row] <= to;

        return {
            hasPoint: (i) => isInTime(rowOf(i)) && !isHidden[activity[rowOf(i)]],
            // Whether a line goes from a point to the next one.
            hasLine(i) {
                if (i + 1 >= length) return false;
                const [a, b] = [rowOf(i), rowOf(i + 1)];
                if (!isInTime(a) || isHidden[activity[a]] || isHidden[activity[b]]) return false;

                const duration = time[b] - time[a];
                if (duration <= 0 || duration >= MAX_TIME) return false;

                const isThinned = step > 1 && !(detailed[i] && detailed[i + 1]);
                // The longer reach would otherwise join separate activities.
                if (isThinned && activities[activity[a]].id !== activities[activity[b]].id) return false;
                const distance = Math.hypot(lat[b] - lat[a], lng[b] - lng[a]) / DEGREES;
                return distance < (isThinned ? MAX_DISTANCE * step : MAX_DISTANCE);
            },
        };
    }

    // The points sorted by the cell they are in. Cells share buckets, as most cells of the world are empty.
    function getGrid() {
        if (grid) return grid;

        const mask = 2 ** Math.ceil(Math.log2(length / 4 + 1)) - 1;
        const bucketOf = (column, row) => (Math.imul(column, 73856093) ^ Math.imul(row, 19349663)) & mask;
        const starts = new Uint32Array(mask + 2);
        const buckets = new Uint32Array(length);
        for (let i = 0; i < length; i++) {
            buckets[i] = bucketOf(cellOf(lngOf(i)), cellOf(latOf(i)));
            starts[buckets[i] + 1]++;
        }
        for (let bucket = 0; bucket <= mask; bucket++) starts[bucket + 1] += starts[bucket];
        const next = starts.slice();
        const order = new Uint32Array(length);
        for (let i = 0; i < length; i++) order[next[buckets[i]]++] = i;
        return (grid = { bucketOf, starts, order });
    }

    // Calls visit with each point in the area until it returns true.
    function eachNear(minLng, minLat, maxLng, maxLat, visit) {
        const { bucketOf, starts, order } = getGrid();
        const [west, east, south, north] = [minLng, maxLng, minLat, maxLat].map((degrees) => degrees * DEGREES);
        const visitInside = (i) => {
            const row = rowOf(i);
            return lng[row] >= west && lng[row] <= east && lat[row] >= south && lat[row] <= north && visit(i);
        };
        const [left, right, bottom, top] = [cellOf(minLng), cellOf(maxLng), cellOf(minLat), cellOf(maxLat)];
        if ((right - left + 1) * (top - bottom + 1) >= starts.length) {
            for (let i = 0; i < length; i++) if (visitInside(i)) return;
            return;
        }
        for (let column = left; column <= right; column++) {
            for (let row = bottom; row <= top; row++) {
                const bucket = bucketOf(column, row);
                for (let k = starts[bucket]; k < starts[bucket + 1]; k++) if (visitInside(order[k])) return;
            }
        }
    }

    return {
        // Positions are (longitude, latitude, 0), as the heatmap draws a wrong image with two numbers.
        // Types are indexes in typeNames.
        getPoints() {
            const positions = new Float64Array(length * 3);
            const times = new Float64Array(length);
            const types = new Uint16Array(length);
            for (let i = 0; i < length; i++) {
                const row = rowOf(i);
                positions[i * 3] = lng[row] / DEGREES;
                positions[i * 3 + 1] = lat[row] / DEGREES;
                times[i] = time[row];
                types[i] = typeOf[activity[row]];
            }
            return { length, step, positions, times, types, typeNames, detailed: detailed && detailed.slice() };
        },

        // For each point, the colour of the line to the next one, and a width of 1 if there is a line and 0 if not.
        getLines({ filter }) {
            const { hasLine } = createFilter(filter);
            const count = Math.max(0, length - 1);
            const colors = new Uint8Array(count * 4);
            const widths = new Float32Array(count);
            for (let i = 0; i < count; i++) {
                if (!hasLine(i)) continue;
                const bearing = getBearing([lngOf(i), latOf(i)], [lngOf(i + 1), latOf(i + 1)]);
                colors.set(BEARING_COLORS[Math.round(bearing) % 360], i * 4);
                colors[i * 4 + 3] = 255;
                widths[i] = 1;
            }
            return { colors, widths };
        },

        // The nearest point within radius pixels as { type, activityId, time }, or null. It is searched for in
        // the data, so it does not depend on how large or visible the points are drawn. On a line it is the
        // end closest to the cursor.
        findPoint({ lng: atLng, lat: atLat, zoom, radius, filter }) {
            // Zoom levels are based on a 512 pixel world.
            const lngPerPixel = 360 / (512 * 2 ** zoom);
            const latPerPixel = lngPerPixel * Math.cos((atLat * Math.PI) / 180);
            const toX = (i) => (lngOf(i) - atLng) / lngPerPixel;
            const toY = (i) => (latOf(i) - atLat) / latPerPixel;
            const { hasPoint, hasLine } = createFilter(filter);
            // A line is found from where it starts, which can be this far from the cursor.
            const reach = filter.lines ? MAX_DISTANCE * step : 0;
            const lngReach = radius * lngPerPixel + reach;
            const latReach = radius * latPerPixel + reach;

            let best = -1;
            let bestDistance = radius;
            eachNear(atLng - lngReach, atLat - latReach, atLng + lngReach, atLat + latReach, (i) => {
                const [x, y] = [toX(i), toY(i)];
                const distance = Math.hypot(x, y);
                if (filter.points && distance <= bestDistance && hasPoint(i)) {
                    bestDistance = distance;
                    best = i;
                }
                if (filter.lines && i + 1 < length) {
                    const line = distanceToSegment(x, y, toX(i + 1), toY(i + 1));
                    if (line.distance <= bestDistance && hasLine(i)) {
                        bestDistance = line.distance;
                        best = line.t < 0.5 ? i : i + 1;
                    }
                }
                return bestDistance <= CLOSE_ENOUGH_PIXELS;
            });
            if (best < 0) return null;

            const { id, type } = activities[activity[rowOf(best)]];
            return { type: type || "Other", activityId: id, time: time[rowOf(best)] };
        },

        // The points and lines of one activity, as positions of points and of the ends of each line.
        getActivity({ activityId, filter }) {
            const { hasPoint, hasLine } = createFilter(filter);
            const isOfActivity = activities.map(({ id }) => id === activityId);
            const [points, sources, targets] = [[], [], []];
            for (let i = 0; i < length; i++) {
                if (!isOfActivity[activity[rowOf(i)]]) continue;
                if (filter.points && hasPoint(i)) points.push(lngOf(i), latOf(i), 0);
                if (filter.lines && hasLine(i) && isOfActivity[activity[rowOf(i + 1)]]) {
                    sources.push(lngOf(i), latOf(i), 0);
                    targets.push(lngOf(i + 1), latOf(i + 1), 0);
                }
            }
            return { points: Float64Array.from(points), sources: Float64Array.from(sources), targets: Float64Array.from(targets) };
        },
    };
}

// Answers questions about drawings by their id, so that an answer is never about another one than the map shows.
export function createDrawings() {
    const drawings = new Map();
    let lastId = 0;
    const ask = (method) => ({ id, ...args }) => drawings.get(id)?.[method](args) ?? null;

    return {
        add(contents) {
            const drawing = createDrawing(contents);
            drawings.set(++lastId, drawing);
            return { id: lastId, ...drawing.getPoints() };
        },
        clear: () => drawings.clear(),

        getLines: ask("getLines"),
        findPoint: ask("findPoint"),
        getActivity: ask("getActivity"),
        // Called when the map shows a drawing, as the ones before it are not needed any more.
        forgetOlder({ id }) {
            for (const other of drawings.keys()) if (other < id) drawings.delete(other);
        },
    };
}
