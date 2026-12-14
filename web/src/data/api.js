import { createDrawings } from "./drawing";
import { DEGREES, allocate, MAP_NAMES } from "./local/columns";

// The API runs on the machine that served the page, which is not localhost when opened from a phone.
// A secure page cannot use the plain HTTP address, so the HTTPS server passes these on to the API.
const API_URL = window.location.protocol === "https:"
    ? `${window.location.origin}/api`
    : `http://${window.location.hostname}:3001`;
// Most points in one response.
const PAGE_SIZE = 500000;

async function fetchJson(path, params, signal) {
    const response = await fetch(`${API_URL}${path}?${new URLSearchParams(params)}`, { signal });
    if (!response.ok) throw new Error(`Request to ${path} failed: ${response.status}`);
    const body = await response.json();
    signal.throwIfAborted();
    return body;
}

// The API returns every point everywhere when these are left out.
function selectionParams({ source, maxPoints = null, bounds = null }) {
    const params = { source };
    if (maxPoints !== null) params.max_points = maxPoints;
    if (bounds !== null) [params.minLng, params.minLat, params.maxLng, params.maxLat] = bounds;
    return params;
}

// { first_timestamp, last_timestamp }, both null when there are no points.
export function getDateRange({ source, signal }) {
    return fetchJson("/timestamps", { source }, signal);
}

// [{ type, count }], largest first.
export function getTypes({ source, signal }) {
    return fetchJson("/locations/types", { source }, signal);
}

// { count, step }: how many points there are, after leaving out all but every step-th.
function getCount({ signal, ...selection }) {
    return fetchJson("/locations/count", selectionParams(selection), signal);
}

// The points in time order, as a dataset like those of the browser version.
async function getDataset({ signal, onLoaded = () => {}, ...selection }) {
    const parts = [];
    const activities = [];
    const indexes = new Map();
    let length = 0;
    let points;
    do {
        const page = parts.length + 1;
        points = await fetchJson("/locations", { ...selectionParams(selection), page, limit: PAGE_SIZE }, signal);
        const columns = allocate(points.length, MAP_NAMES);
        points.forEach(({ geojson: { coordinates: [lat, lng] }, timestamp, type, activity_id: id }, i) => {
            const key = JSON.stringify([id, type]);
            if (!indexes.has(key)) indexes.set(key, activities.push({ id, type }) - 1);
            columns.time[i] = Date.parse(timestamp);
            columns.lat[i] = Math.round(lat * DEGREES);
            columns.lng[i] = Math.round(lng * DEGREES);
            columns.activity[i] = indexes.get(key);
        });
        parts.push(columns);
        length += points.length;
        onLoaded(length);
    } while (points.length === PAGE_SIZE);
    return { length, columns: joinColumns(parts), activities };
}

function joinColumns(parts) {
    const all = allocate(parts.reduce((sum, { time }) => sum + time.length, 0), MAP_NAMES);
    let start = 0;
    for (const columns of parts) {
        for (const name of MAP_NAMES) all[name].set(columns[name], start);
        start += columns.time.length;
    }
    return all;
}

// Swaps the thinned points in an area for all of its points, keeping the time order.
function addDetail(thinned, detail, [minLng, minLat, maxLng, maxLat]) {
    const columns = joinColumns([thinned.columns, detail.columns]);
    const { time, lat, lng, activity } = columns;
    for (let row = thinned.length; row < time.length; row++) activity[row] += thinned.activities.length;

    const rows = [];
    let next = thinned.length;
    for (let row = 0; row < thinned.length; row++) {
        const [y, x] = [lat[row] / DEGREES, lng[row] / DEGREES];
        if (x >= minLng && x <= maxLng && y >= minLat && y <= maxLat) continue;
        while (next < time.length && time[next] <= time[row]) rows.push(next++);
        rows.push(row);
    }
    while (next < time.length) rows.push(next++);

    return {
        dataset: { length: time.length, columns, activities: [...thinned.activities, ...detail.activities] },
        rows: Uint32Array.from(rows),
        detailed: Uint8Array.from(rows, (row) => (row >= thinned.length ? 1 : 0)),
    };
}

const drawings = createDrawings();
// The last one without an area, so that only the area is loaded when moving on the map.
let whole = null; // { key, dataset, step }

export async function getDrawing({ source, maxPoints = null, area = null, onProgress = () => {}, signal }) {
    const key = `${source} ${maxPoints}`;
    if (!area || whole?.key !== key) {
        const { count: total, step } = await getCount({ source, maxPoints, signal });
        onProgress({ loaded: 0, total });
        const dataset = await getDataset({ source, maxPoints, signal, onLoaded: (loaded) => onProgress({ loaded, total }) });
        whole = { key, dataset, step };
    }
    const { dataset, step } = whole;
    if (step === 1) return drawings.add({ dataset });
    if (!area) return drawings.add({ dataset, step, detailed: new Uint8Array(dataset.length) });
    return drawings.add({ step, ...addDetail(dataset, await getDataset({ source, bounds: area, signal }), area) });
}

// The first of the areas that has at most maxPoints, or null.
export async function findArea({ source, areas, maxPoints, signal }) {
    for (const bounds of areas) {
        const { count } = await getCount({ source, bounds, signal });
        if (count <= maxPoints) return bounds;
    }
    return null;
}

export const getLines = async (args) => drawings.getLines(args);
export const findPoint = async (args) => drawings.findPoint(args);
export const getActivity = async (args) => drawings.getActivity(args);
export const forgetOlder = async (args) => drawings.forgetOlder(args);
