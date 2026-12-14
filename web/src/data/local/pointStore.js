import { DEGREES, emptyDataset, mergeDatasets } from "./columns";

// Answers the same questions as the API, from datasets in memory.
export function createPointStore() {
    const datasets = {};
    const datasetOf = (source) => datasets[source] ?? emptyDataset();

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
    function getCount({ source, maxPoints = null, bounds = null }) {
        const dataset = datasetOf(source);
        let total = 0;
        if (bounds === null) total = dataset.length;
        else eachRow(dataset, bounds, () => { total++; });
        const step = maxPoints === null ? 1 : Math.max(1, Math.ceil(total / maxPoints));
        return { count: Math.ceil(total / step), step };
    }

    return {
        getCount,

        getDateRange({ source }) {
            const { length, columns: { time } } = datasetOf(source);
            const toText = (row) => (length > 0 ? new Date(time[row]).toISOString() : null);
            return { first_timestamp: toText(0), last_timestamp: toText(length - 1) };
        },

        getTypes({ source }) {
            const { columns: { activity }, activities } = datasetOf(source);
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

        getPoints({ source, maxPoints = null, bounds = null, page, limit }) {
            const dataset = datasetOf(source);
            const { columns: { time, lat, lng, activity }, activities } = dataset;
            const { step } = maxPoints === null ? { step: 1 } : getCount({ source, maxPoints, bounds });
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

        // Adds imported datasets to the ones that are there, and returns how many points were new.
        add(imported) {
            let added = 0;
            for (const source in imported) {
                const existing = datasetOf(source);
                // Copies, as merging empties what it is given and has to leave the data alone if it fails.
                const merged = existing.length > 0 ? mergeDatasets([{ ...existing }, { ...imported[source] }]) : imported[source];
                added += merged.length - existing.length;
                datasets[source] = merged;
            }
            return { added };
        },
    };
}
