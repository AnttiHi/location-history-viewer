import { DEGREES, MAP_NAMES, mergeDatasets } from "./columns";

// The map does not need the workout columns, so they are only in memory while importing.
const withoutWorkout = ({ length, columns, activities }) => ({
    length,
    columns: Object.fromEntries(MAP_NAMES.map((name) => [name, columns[name]])),
    activities,
});

// Answers the same questions as the API, from datasets in memory. Each is read from the storage
// when it is first needed.
export function createPointStore(storage) {
    const datasets = new Map(); // source -> promise of its dataset

    function datasetOf(source) {
        if (!datasets.has(source)) {
            const reading = storage.readDataset(source);
            datasets.set(source, reading);
            // Lets the next question try again.
            reading.catch(() => {
                if (datasets.get(source) === reading) datasets.delete(source);
            });
        }
        return datasets.get(source);
    }

    // Calls visit with each row in the area, in time order, until it returns false.
    function eachRow({ length, columns: { lat, lng } }, bounds, visit) {
        const [minLng, minLat, maxLng, maxLat] = bounds ?? [-Infinity, -Infinity, Infinity, Infinity];
        for (let row = 0; row < length; row++) {
            const y = lat[row] / DEGREES;
            const x = lng[row] / DEGREES;
            if (y >= minLat && y <= maxLat && x >= minLng && x <= maxLng && visit(row) === false) return;
        }
    }

    // Keeping every step-th point leaves at most maxPoints, spread evenly over the whole history.
    function countPoints(dataset, maxPoints, bounds) {
        let total = 0;
        if (bounds === null) total = dataset.length;
        else eachRow(dataset, bounds, () => { total++; });
        const step = maxPoints === null ? 1 : Math.max(1, Math.ceil(total / maxPoints));
        return { count: Math.ceil(total / step), step };
    }

    return {
        async getCount({ source, maxPoints = null, bounds = null }) {
            return countPoints(await datasetOf(source), maxPoints, bounds);
        },

        async getDateRange({ source }) {
            const { length, columns: { time } } = await datasetOf(source);
            const toText = (row) => (length > 0 ? new Date(time[row]).toISOString() : null);
            return { first_timestamp: toText(0), last_timestamp: toText(length - 1) };
        },

        async getTypes({ source }) {
            const { columns: { activity }, activities } = await datasetOf(source);
            const perActivity = new Uint32Array(activities.length);
            for (const index of activity) perActivity[index]++;
            const counts = new Map();
            activities.forEach(({ type }, index) => {
                if (perActivity[index] > 0) counts.set(type, (counts.get(type) ?? 0) + perActivity[index]);
            });
            return [...counts]
                .map(([type, count]) => ({ type, count }))
                .sort((a, b) => b.count - a.count || (a.type < b.type ? -1 : 1));
        },

        async getPoints({ source, maxPoints = null, bounds = null, page, limit }) {
            const dataset = await datasetOf(source);
            const { columns: { time, lat, lng, activity }, activities } = dataset;
            const { step } = maxPoints === null ? { step: 1 } : countPoints(dataset, maxPoints, bounds);
            const first = (page - 1) * limit * step;
            const points = [];
            let position = 0;
            eachRow(dataset, bounds, (row) => {
                if (position >= first && (position - first) % step === 0) {
                    const { id, type } = activities[activity[row]];
                    points.push({
                        id: row,
                        geojson: { type: "Point", coordinates: [lat[row] / DEGREES, lng[row] / DEGREES] },
                        timestamp: new Date(time[row]).toISOString(),
                        type,
                        activity_id: id,
                    });
                }
                position++;
                return points.length < limit;
            });
            return points;
        },

        // Saves imported datasets together with the ones that are there, and returns how many points were new.
        // If that fails, what was there stays as it was.
        async add({ datasets: imported, files }) {
            for (;;) {
                const changes = [];
                let added = 0;
                for (const source in imported) {
                    // Makes room. A question asked meanwhile reads the saved points again.
                    datasets.delete(source);
                    const existing = await storage.readDataset(source, { workout: true });
                    // A copy, as merging empties what it is given and may have to be done again.
                    const dataset = existing.length > 0 ? mergeDatasets([existing, { ...imported[source] }]) : imported[source];
                    added += dataset.length - existing.length;
                    changes.push({ source, dataset, replaces: existing.revision });
                }
                // Another tab may have imported or deleted something in the meantime.
                if (!(await storage.save({ changes, files }))) continue;

                for (const { source, dataset } of changes) datasets.set(source, Promise.resolve(withoutWorkout(dataset)));
                return { added };
            }
        },

        getKnownKeys: () => storage.readKnownKeys(),
        getSummary: () => storage.readSummary(),

        async deleteAll() {
            await storage.clear();
            datasets.clear();
        },
    };
}
