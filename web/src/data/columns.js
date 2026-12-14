// Points are kept as one array per value instead of one object per point, to fit millions of them.
export const CHUNK_POINTS = 250000;
export const DEGREES = 1e7;

const WORKOUT_TYPES = {
    distance: Float32Array, // metres since the start of the activity
    altitude: Uint16Array, // steps of 20 cm from -1,000 m
    speed: Uint16Array, // centimetres per second
    heartRate: Uint8Array, // beats per minute
    cadence: Uint8Array, // as recorded
};
const MAP_TYPES = {
    time: Float64Array, // milliseconds, UTC
    lat: Int32Array, // degrees x 10,000,000
    lng: Int32Array,
    activity: Uint32Array, // index in the list of activities
};
const TYPES = { ...MAP_TYPES, ...WORKOUT_TYPES };
const NAMES = Object.keys(TYPES);
export const MAP_NAMES = Object.keys(MAP_TYPES);
export const WORKOUT_NAMES = Object.keys(WORKOUT_TYPES);
export const BYTES_PER_POINT = NAMES.reduce((sum, name) => sum + TYPES[name].BYTES_PER_ELEMENT, 0);

// The largest value means "missing", as 0 is a real value.
export const MISSING = { distance: NaN, altitude: 65535, speed: 65535, heartRate: 255, cadence: 255 };
const isMissing = (name, value) => Object.is(value, MISSING[name]);

export const allocate = (length, names = NAMES) => Object.fromEntries(names.map((name) => [name, new TYPES[name](length)]));
const toStep = (value, largest) => Math.min(largest, Math.max(0, Math.round(value)));

export const emptyDataset = () => ({ length: 0, columns: allocate(0), activities: [] });
export const buffersOf = ({ columns }) => NAMES.map((name) => columns[name].buffer);

// Collects points and activities while files are read. It grows in pieces, so nothing is copied.
export class DatasetBuilder {
    chunks = [];
    length = 0;
    activities = [];

    addPoint(time, lat, lng, activity, workout) {
        if (!Number.isFinite(time)) throw new Error("A point has an invalid time");
        if (!(Math.abs(lat) <= 90 && Math.abs(lng) <= 180)) throw new Error("A point has an invalid position");

        const offset = this.length % CHUNK_POINTS;
        const chunk = (this.chunks[(this.length - offset) / CHUNK_POINTS] ??= allocate(CHUNK_POINTS));
        const { distance, altitude, speed, heartRate, cadence } = workout;
        chunk.time[offset] = time;
        chunk.lat[offset] = Math.round(lat * DEGREES);
        chunk.lng[offset] = Math.round(lng * DEGREES);
        chunk.activity[offset] = activity;
        chunk.distance[offset] = Number.isFinite(distance) ? distance : MISSING.distance;
        chunk.altitude[offset] = Number.isFinite(altitude) ? toStep((altitude + 1000) * 5, 65534) : MISSING.altitude;
        chunk.speed[offset] = Number.isFinite(speed) ? toStep(speed * 100, 65534) : MISSING.speed;
        chunk.heartRate[offset] = Number.isFinite(heartRate) ? toStep(heartRate, 254) : MISSING.heartRate;
        chunk.cadence[offset] = Number.isFinite(cadence) ? toStep(cadence, 254) : MISSING.cadence;
        this.length++;
    }

    // Remembers the current end, to go back to it when a file turns out to be broken.
    mark() {
        return { length: this.length, activities: this.activities.length };
    }

    rollBack(mark) {
        this.length = mark.length;
        this.activities.length = mark.activities;
    }

    // The points as a dataset, sorted and without duplicates. The builder is empty afterwards.
    finish() {
        const { length, chunks, activities } = this;
        const parts = [];
        for (let start = 0; start < length; start += CHUNK_POINTS) {
            parts.push({ length: Math.min(CHUNK_POINTS, length - start), columns: chunks[start / CHUNK_POINTS], activities });
        }
        // Only the parts hold the chunks now, so each can be freed once it is copied.
        chunks.length = 0;
        this.length = 0;
        this.activities = [];
        return mergeDatasets(parts);
    }
}

// The id is not unique in Google's exports, not even with the type and times: the same walk can
// be there several times with different routes, which only the distance tells apart.
const activityKey = ({ id, type, start, end, distance }) => (
    JSON.stringify([id, type, start, end, distance === null ? null : Math.round(distance * 100)])
);

// Joins datasets into a new one in time order. Of points with the same time and position only the
// first is kept, with its missing workout values filled from the others. The columns are taken
// out of the given parts on the way, so that they can be freed.
export function mergeDatasets(parts) {
    const activities = [];
    const indexByKey = new Map();
    const indexesByList = new Map(); // parts can share a list of activities
    for (const part of parts) {
        if (indexesByList.has(part.activities)) continue;
        indexesByList.set(part.activities, part.activities.map((activity) => {
            const key = activityKey(activity);
            if (!indexByKey.has(key)) indexByKey.set(key, activities.push(activity) - 1);
            return indexByKey.get(key);
        }));
    }

    const total = parts.reduce((sum, part) => sum + part.length, 0);
    const all = allocate(total);
    let start = 0;
    for (const part of parts) {
        for (const name of NAMES) all[name].set(part.columns[name].subarray(0, part.length), start);
        const indexes = indexesByList.get(part.activities);
        for (let i = start; i < start + part.length; i++) all.activity[i] = indexes[all.activity[i]];
        start += part.length;
        part.columns = null;
    }

    const { time, lat, lng } = all;
    const compare = (a, b) => time[a] - time[b] || lat[a] - lat[b] || lng[a] - lng[b] || a - b;
    const order = new Uint32Array(total);
    let sorted = true;
    for (let i = 0; i < total; i++) {
        order[i] = i;
        if (sorted && i > 0 && compare(i - 1, i) > 0) sorted = false;
    }
    if (!sorted) order.sort(compare);

    let length = 0;
    for (let i = 0; i < total; i++) {
        const row = order[i];
        const kept = length > 0 ? order[length - 1] : -1;
        if (kept >= 0 && time[kept] === time[row] && lat[kept] === lat[row] && lng[kept] === lng[row]) {
            for (const name in WORKOUT_TYPES) {
                if (isMissing(name, all[name][kept])) all[name][kept] = all[name][row];
            }
        } else {
            order[length++] = row;
        }
    }

    const columns = {};
    for (const name of NAMES) {
        const from = all[name];
        const to = new TYPES[name](length);
        for (let i = 0; i < length; i++) to[i] = from[order[i]];
        columns[name] = to;
        all[name] = null;
    }
    return { length, columns, activities };
}
