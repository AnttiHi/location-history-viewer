// What the formats have in common when they make activity records.

// A short text cut from a longer one can keep all of the longer one in memory. Text that is kept
// after reading has to be copied, or each activity holds on to a piece of its file.
export const copyText = (text) => JSON.parse(JSON.stringify(text));
export const toNumber = (text) => (text.trim() === "" ? NaN : Number(text));

function sumOf(laps, name) {
    const known = laps.filter((lap) => lap[name] !== null);
    return known.length ? known.reduce((sum, lap) => sum + lap[name], 0) : null;
}

// Taken from the laps and not from the points, which can be thinned or shared with other activities.
// Without laps every total is null, for not known.
export function totalsOf(laps) {
    const withHeartRate = laps.filter((lap) => lap.averageHeartRate !== null && lap.duration > 0);
    const time = sumOf(withHeartRate, "duration");
    const highest = laps.map((lap) => lap.maxHeartRate).filter((value) => value !== null);
    return {
        distance: sumOf(laps, "distance"),
        duration: sumOf(laps, "duration"),
        calories: sumOf(laps, "calories"),
        averageHeartRate: time ? withHeartRate.reduce((sum, lap) => sum + lap.averageHeartRate * lap.duration, 0) / time : null,
        maxHeartRate: highest.length ? Math.max(...highest) : null,
    };
}

// The type that a free-form name of a sport stands for, as in the loader.
export function typeFromName(name) {
    const lowered = (name ?? "").trim().toLowerCase();
    if (lowered.includes("run")) return "Running";
    if (lowered.includes("walk")) return "Walking";
    if (["bik", "cycl", "ride"].some((part) => lowered.includes(part))) return "Biking";
    if (lowered === "" || lowered === "generic" || /^\d+$/.test(lowered)) return "Other";
    const spaced = lowered.replaceAll("_", " ");
    return copyText(spaced[0].toUpperCase() + spaced.slice(1));
}

// Files without an id for their activity use its first time, written as in the loader.
export const idFromTime = (time) => {
    const text = new Date(time).toISOString().slice(0, -1);
    return text.endsWith(".000") ? text.slice(0, -4) : `${text}000`;
};

// An activity that is added to the builder with its first point, so that it has no record without one.
export function createActivity(builder) {
    let index = null;
    let id = null;
    let start = Infinity;
    let end = -Infinity;
    return {
        includeTime(time) {
            start = Math.min(start, time);
            end = Math.max(end, time);
        },
        addPoint(time, lat, lng, workout = {}) {
            if (index === null) {
                if (!Number.isFinite(time)) throw new Error("A point has an invalid time");
                id = idFromTime(time);
                index = builder.activities.push(null) - 1;
            }
            this.includeTime(time);
            builder.addPoint(time, lat, lng, index, workout);
        },
        // Returns whether there was a point.
        close({ type, laps = [], totals = totalsOf(laps) }) {
            if (index === null) return false;
            builder.activities[index] = { id, type, start, end, ...totals, laps };
            return true;
        },
    };
}
