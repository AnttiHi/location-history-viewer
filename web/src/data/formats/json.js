import { toNumber, totalsOf } from "./activity";
import { createJsonItemReader } from "./jsonItems";
import { parseTime } from "../time";

const LOCATION_SAMPLE = "com.google.location.sample";
// Some of Google's positions are too large by this, from a number that did not fit.
const OVERFLOW = 2 ** 32;

const fixOverflow = (value, largest) => (value > largest ? value - OVERFLOW : value);

function parsePosition(text) {
    const parts = text.replaceAll("°", "").split(",");
    if (parts.length !== 2) throw new Error("A position is not a latitude and a longitude");
    return parts.map(toNumber);
}

// Adds location history to the builder: Records.json, Timeline.json from a phone, or the location samples of
// a Google Fit "All Data" export. Other JSON files are not recognised.
export function createJsonParser(builder) {
    let recognised = false;
    let index = null;

    function addPoint(time, lat, lng) {
        // These points belong to no activity, so they all share one record. It is the same for every file.
        index ??= builder.activities.push({ id: null, type: "Other", start: null, end: null, ...totalsOf([]), laps: [] }) - 1;
        builder.addPoint(time, lat, lng, index, {});
    }

    const reader = createJsonItemReader({
        locations({ latitudeE7, longitudeE7, timestamp, timestampMs }) {
            if (typeof latitudeE7 !== "number" || typeof longitudeE7 !== "number") return;
            const lat = fixOverflow(latitudeE7, 90e7) / 1e7;
            const lng = fixOverflow(longitudeE7, 180e7) / 1e7;
            // One wrong position should not stop a history of many years.
            if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return;
            addPoint(timestamp === undefined ? Number(timestampMs) : parseTime(timestamp), lat, lng);
        },
        semanticSegments({ timelinePath = [] }) {
            for (const { point, time } of timelinePath) addPoint(parseTime(time), ...parsePosition(point));
        },
        rawSignals({ position }) {
            if (position) addPoint(parseTime(position.timestamp), ...parsePosition(position.LatLng));
        },
        "Data Points"({ dataTypeName, fitValue, startTimeNanos }) {
            if (dataTypeName !== LOCATION_SAMPLE) return;
            recognised = true;
            addPoint(Math.round(Number(startTimeNanos) / 1e6), fitValue[0].value.fpVal, fitValue[1].value.fpVal);
        },
    }, (name) => {
        // Google Fit has a file like this for each kind of data, and most of them have no positions.
        if (name !== "Data Points") recognised = true;
    });

    return {
        write: reader.write,
        end() {
            reader.end();
            return { recognised };
        },
    };
}
