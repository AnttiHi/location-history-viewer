import { createActivity, toNumber } from "./activity";
import { createXmlReader } from "./xml";
import { parseTime } from "../time";

// Adds the points of a KML file that have a time: each gx:Track is an activity, and the placemarks
// with a time are one together. Plain lines are left out, as they have no time for each point.
export function createKmlParser(builder) {
    const placemarks = createActivity(builder);
    let placemark = null;
    let track = null;

    const addPoint = (activity, time, [lng = "", lat = ""]) => activity.addPoint(parseTime(time), toNumber(lat), toNumber(lng));

    function closeTrack() {
        // All times come first and then all positions, in the same order.
        const activity = createActivity(builder);
        const { times, positions } = track;
        for (let i = 0; i < Math.min(times.length, positions.length); i++) {
            if (times[i] && positions[i]) addPoint(activity, times[i], positions[i].trim().split(/\s+/));
        }
        activity.close({ type: "Other" });
        track = null;
    }

    const reader = createXmlReader({
        open(tag) {
            if (tag === "Placemark") placemark = {};
            else if (tag === "Track") track = { times: [], positions: [] };
        },
        close(tag, text, parent, path) {
            if (track) {
                if (tag === "Track") closeTrack();
                else if (tag === "when" && parent === "Track") track.times.push(text);
                else if (tag === "coord" && parent === "Track") track.positions.push(text);
            } else if (placemark) {
                const isDirect = path.at(-2) === "Placemark";
                if (tag === "when" && parent === "TimeStamp" && isDirect) placemark.time = text;
                else if (tag === "coordinates" && parent === "Point" && isDirect) placemark.position = text;
                else if (tag === "Placemark") {
                    if (placemark.time && placemark.position) addPoint(placemarks, placemark.time, placemark.position.split(","));
                    placemark = null;
                }
            }
        },
    });

    return {
        write: reader.write,
        end() {
            reader.end();
            placemarks.close({ type: "Other" });
            return {};
        },
    };
}
