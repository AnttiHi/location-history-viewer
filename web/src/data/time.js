const TIME = /^(\d{4}-\d\d-\d\d)[T ](\d\d:\d\d(?::\d\d(?:\.\d+)?)?)(Z|[+-]\d\d(?::?\d\d)?)?$/i;

// Milliseconds in UTC, or NaN. A time without a zone is UTC, which Date.parse would read as local time.
export function parseTime(text) {
    const match = TIME.exec(text.trim());
    if (!match) return NaN;

    const [, date, time, zone = "Z"] = match;
    const digits = zone.slice(1).replace(":", "").padEnd(4, "0");
    const offset = /^z$/i.test(zone) ? "Z" : `${zone[0]}${digits.slice(0, 2)}:${digits.slice(2)}`;
    return Date.parse(`${date}T${time}${offset}`);
}
