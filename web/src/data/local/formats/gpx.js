import { createActivity, toNumber, typeFromName } from "./activity";
import { createXmlReader } from "./xml";
import { parseTime } from "../time";

// Workout values have no fixed place: they are in extensions that differ between apps.
const POINT_VALUES = {
    ele: "altitude", speed: "speed", distance: "distance",
    hr: "heartRate", heartrate: "heartRate", cad: "cadence", cadence: "cadence",
};

// Adds each track of a GPX file to the builder as an activity. Points without a time are left out.
export function createGpxParser(builder) {
    let withoutPosition = 0;
    let track = null;
    let type = null;
    let point = null;

    function closePoint() {
        if (point.time) track.addPoint(parseTime(point.time), toNumber(point.lat), toNumber(point.lng), point);
        point = null;
    }

    const reader = createXmlReader({
        open(tag, { lat = "", lon = "" }) {
            if (tag === "trk") {
                track = createActivity(builder);
                type = null;
            } else if (tag === "trkpt" && track) {
                point = { lat, lng: lon };
            }
        },
        close(tag, text, parent) {
            if (point) {
                if (tag === "trkpt") closePoint();
                else if (tag === "time" && parent === "trkpt") point.time ??= text;
                else if (Object.hasOwn(POINT_VALUES, tag.toLowerCase())) point[POINT_VALUES[tag.toLowerCase()]] = toNumber(text);
            } else if (track) {
                if (tag === "type" && parent === "trk") type ??= text;
                else if (tag === "trk") {
                    if (!track.close({ type: typeFromName(type) })) withoutPosition++;
                    track = null;
                }
            }
        },
    });

    return {
        write: reader.write,
        end() {
            reader.end();
            return { withoutPosition };
        },
    };
}
