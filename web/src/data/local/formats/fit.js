import { createActivity, totalsOf, typeFromName } from "./activity";
import { readFitMessages } from "./fitMessages";

const FIT_EPOCH = Date.UTC(1989, 11, 31);
const DEGREES = 180 / 2 ** 31; // per "semicircle"
// Times below this count from when the device was turned on, so the real time is not known.
const FIRST_REAL_TIME = 0x10000000;

// The numbers of messages and of their fields, from the FIT profile.
const RECORD = 20;
const SESSION = 18;
const LAP = 19;
const SPORT = 12;
const TIMESTAMP = 253;
const SPORTS = {
    0: "generic", 1: "running", 2: "cycling", 3: "transition", 4: "fitness_equipment", 5: "swimming", 6: "basketball",
    7: "soccer", 8: "tennis", 9: "american_football", 10: "training", 11: "walking", 12: "cross_country_skiing",
    13: "alpine_skiing", 14: "snowboarding", 15: "rowing", 16: "mountaineering", 17: "hiking", 18: "multisport",
    19: "paddling", 20: "flying", 21: "e_biking", 22: "motorcycling", 23: "boating", 24: "driving", 25: "golf",
    26: "hang_gliding", 27: "horseback_riding", 28: "hunting", 29: "fishing", 30: "inline_skating", 31: "rock_climbing",
    32: "sailing", 33: "ice_skating", 34: "sky_diving", 35: "snowshoeing", 36: "snowmobiling",
    37: "stand_up_paddleboarding", 38: "surfing", 39: "wakeboarding", 40: "water_skiing", 41: "kayaking", 42: "rafting",
    43: "windsurfing", 44: "kitesurfing", 45: "tactical", 46: "jumpmaster", 47: "boxing", 48: "floor_climbing",
    49: "baseball", 53: "diving", 62: "hiit", 64: "racket", 65: "wheelchair_push_walk", 66: "wheelchair_push_run",
    67: "meditation", 69: "disc_golf", 71: "cricket", 72: "rugby", 73: "hockey", 74: "lacrosse", 75: "volleyball",
    76: "water_tubing", 77: "wakesurfing", 80: "mixed_martial_arts", 82: "snorkeling", 83: "dance", 84: "jump_rope",
    254: "all",
};

const toTime = (seconds) => (seconds >= FIRST_REAL_TIME ? FIT_EPOCH + seconds * 1000 : null);
const scale = (value, divisor, offset = 0) => (value === null ? null : value / divisor - offset);

// A session and a lap have the same fields, except for the numbers of the heart rates.
const readLap = (get, averageHeartRate, maxHeartRate) => ({
    start: toTime(get(2)),
    duration: scale(get(8) ?? get(7), 1000), // without pauses, if known
    distance: scale(get(9), 100),
    calories: get(11),
    averageHeartRate: get(averageHeartRate),
    maxHeartRate: get(maxHeartRate),
});

const toPoint = (get) => ({
    altitude: scale(get(78) ?? get(2), 5, 500) ?? undefined,
    heartRate: get(3) ?? undefined,
    cadence: get(4) ?? undefined,
    distance: scale(get(5), 100) ?? undefined,
    speed: scale(get(73) ?? get(6), 1000) ?? undefined,
});

// Adds a FIT file to the builder as one activity, as the loader does. Points without a position are left out.
export function createFitParser(builder) {
    const pieces = [];

    return {
        write: (bytes) => { pieces.push(bytes); },
        async end() {
            const activity = createActivity(builder);
            const sessions = [];
            const laps = [];
            let sport = null;
            let hasRecords = false;
            readFitMessages(new Uint8Array(await new Blob(pieces).arrayBuffer()), (number, get) => {
                if (number === RECORD) {
                    const time = toTime(get(TIMESTAMP));
                    if (time === null) return;
                    hasRecords = true;
                    activity.includeTime(time);
                    const [lat, lng] = [get(0), get(1)];
                    if (lat !== null && lng !== null) activity.addPoint(time, lat * DEGREES, lng * DEGREES, toPoint(get));
                } else if (number === LAP) {
                    laps.push(readLap(get, 15, 16));
                } else if (number === SESSION) {
                    sport ??= get(5);
                    sessions.push(readLap(get, 16, 17));
                } else if (number === SPORT) {
                    sport ??= get(0);
                }
            });
            const isAdded = activity.close({
                type: typeFromName(SPORTS[sport]),
                laps,
                totals: totalsOf(sessions.length > 0 ? sessions : laps),
            });
            // Devices also save other things as FIT files, such as settings.
            return { withoutPosition: hasRecords && !isAdded ? 1 : 0 };
        },
    };
}
