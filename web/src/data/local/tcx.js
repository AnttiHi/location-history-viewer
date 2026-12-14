import { SaxesParser } from "saxes";
import { parseTime } from "./time";

// A short text cut from a longer one can keep all of the longer one in memory. Text that is kept
// after reading has to be copied, or each activity holds on to a piece of its file.
const copyText = (text) => JSON.parse(JSON.stringify(text));
const localName = (name) => name.slice(name.indexOf(":") + 1);
const toNumber = (text) => (text.trim() === "" ? NaN : Number(text));
const orNull = (value) => (Number.isFinite(value) ? value : null);

const LAP_VALUES = { TotalTimeSeconds: "duration", DistanceMeters: "distance", Calories: "calories" };
const POINT_VALUES = {
    DistanceMeters: "distance", AltitudeMeters: "altitude", Speed: "speed", Cadence: "cadence", RunCadence: "cadence",
};

function sumOf(laps, name) {
    const known = laps.filter((lap) => lap[name] !== null);
    return known.length ? known.reduce((sum, lap) => sum + lap[name], 0) : null;
}

// Taken from the laps and not from the points, which can be thinned or shared with other activities.
function totalsOf(laps) {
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

// Adds the activities of one TCX file to the builder. Takes the file in pieces of bytes, and throws
// if it is broken. Activities without any point that has a position are left out.
export function createTcxParser(builder) {
    const decoder = new TextDecoder();
    const parser = new SaxesParser();
    const path = [];
    let started = false;
    let text = "";
    let previousTime = null;
    let withoutPosition = 0;
    let activity = null;
    let lap = null;
    let point = null;

    function closePoint() {
        const time = point.time === undefined ? NaN : parseTime(point.time);
        if (Number.isFinite(time)) {
            activity.start = Math.min(activity.start, time);
            activity.end = Math.max(activity.end, time);
        }
        if (point.lat !== undefined && point.lng !== undefined) {
            activity.position = { lat: toNumber(point.lat), lng: toNumber(point.lng) };
        }
        // A point without a position has the previous one, so that its workout values are kept.
        // As in the Docker version, a point with the same time as the one before it is left out.
        if (activity.position && point.time !== undefined) {
            // The record is filled in when the activity ends.
            activity.index ??= builder.activities.push(null) - 1;
        }
        if (activity.index !== undefined && point.time !== undefined && point.time !== previousTime) {
            builder.addPoint(time, activity.position.lat, activity.position.lng, activity.index, point);
            previousTime = point.time;
        }
        point = null;
    }

    function closeActivity() {
        if (activity.index === undefined) {
            withoutPosition++;
        } else {
            const { id, type, start, end, laps } = activity;
            builder.activities[activity.index] = { id, type, start, end, ...totalsOf(laps), laps };
        }
        activity = null;
    }

    function closeLap() {
        activity.laps.push({
            start: orNull(lap.start),
            duration: orNull(lap.duration),
            distance: orNull(lap.distance),
            calories: orNull(lap.calories),
            averageHeartRate: orNull(lap.averageHeartRate),
            maxHeartRate: orNull(lap.maxHeartRate),
        });
        lap = null;
    }

    function readPointValue(tag, parent) {
        // Of several positions in one point, the first is used.
        if (tag === "LatitudeDegrees") point.lat ??= text;
        else if (tag === "LongitudeDegrees") point.lng ??= text;
        else if (tag === "Time" && parent === "Trackpoint") point.time = text;
        else if (tag === "Value" && parent === "HeartRateBpm") point.heartRate = toNumber(text);
        else if (tag in POINT_VALUES) point[POINT_VALUES[tag]] = toNumber(text);
    }

    function readLapValue(tag, parent) {
        if (tag === "Value" && parent === "AverageHeartRateBpm") lap.averageHeartRate = toNumber(text);
        else if (tag === "Value" && parent === "MaximumHeartRateBpm") lap.maxHeartRate = toNumber(text);
        else if (parent === "Lap" && tag in LAP_VALUES) lap[LAP_VALUES[tag]] = toNumber(text);
    }

    const addText = (value) => { text += value; };
    parser.on("error", (error) => { throw error; });
    parser.on("text", addText);
    parser.on("cdata", addText);
    parser.on("opentag", ({ name, attributes }) => {
        const tag = localName(name);
        path.push(tag);
        text = "";
        if (tag === "Activity") {
            activity = { id: null, type: copyText(attributes.Sport ?? "Unknown"), start: Infinity, end: -Infinity, laps: [] };
        } else if (tag === "Lap" && activity) {
            lap = { start: parseTime(attributes.StartTime ?? "") };
        } else if (tag === "Trackpoint" && activity) {
            point = {};
        }
    });
    parser.on("closetag", () => {
        const tag = path.pop();
        const parent = path[path.length - 1];
        if (point) {
            if (tag === "Trackpoint") closePoint();
            else readPointValue(tag, parent);
        } else if (lap) {
            if (tag === "Lap") closeLap();
            else readLapValue(tag, parent);
        } else if (activity) {
            if (tag === "Activity") closeActivity();
            else if (tag === "Id" && parent === "Activity") activity.id = copyText(text);
        }
        text = "";
    });

    function write(piece) {
        // Some exporters put whitespace before the XML declaration.
        const part = started ? piece : piece.trimStart();
        if (part === "") return;
        started = true;
        parser.write(part);
    }

    return {
        write: (bytes) => write(decoder.decode(bytes, { stream: true })),
        // Returns how many activities were left out.
        end() {
            write(decoder.decode());
            parser.close();
            return { withoutPosition };
        },
    };
}
