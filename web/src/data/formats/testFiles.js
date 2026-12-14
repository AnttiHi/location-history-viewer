// Shared by the tests of the formats.
import { readFileSync } from "node:fs";
import { DatasetBuilder } from "../columns";

export const readFixture = (name) => new Uint8Array(readFileSync(`src/data/fixtures/${name}`));

// What the Python loader of the earlier Docker version made of the test files: points as [lat, lng, time, type, activity id].
export const expected = JSON.parse(readFileSync("src/data/expected.json", "utf8"));

export async function parse(createParser, bytes, pieceSize = bytes.length) {
    const builder = new DatasetBuilder();
    const parser = createParser(builder);
    for (let i = 0; i < bytes.length; i += pieceSize) parser.write(bytes.subarray(i, i + pieceSize));
    const result = await parser.end();
    return { ...result, dataset: builder.finish() };
}

export const parseText = (createParser, text) => parse(createParser, new TextEncoder().encode(text));

export const pointsOf = ({ length, columns: { time, lat, lng, activity }, activities }) => (
    Array.from({ length }, (_, i) => [lat[i] / 1e7, lng[i] / 1e7, time[i], activities[activity[i]].type, activities[activity[i]].id])
);

// What the loader's points become when they are saved here: in time order, rounded, and each only once.
export function asSaved(points) {
    const rounded = points.map(([lat, lng, ...rest]) => [Math.round(lat * 1e7) / 1e7, Math.round(lng * 1e7) / 1e7, ...rest]);
    const byPlaceAndTime = new Map(rounded.map((point) => [point.slice(0, 3).join(), point]));
    return [...byPlaceAndTime.values()].sort((a, b) => a[2] - b[2] || a[0] - b[0] || a[1] - b[1]);
}
