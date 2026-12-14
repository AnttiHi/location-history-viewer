import { openDB } from "idb";
import {
    BYTES_PER_POINT, CHUNK_POINTS, MAP_NAMES, WORKOUT_NAMES, allocate, emptyDataset,
} from "./columns";

// The version of the format. Raise it when the format changes, and convert older data in upgrade().
const VERSION = 1;
const STORES = ["sources", "chunks", "workoutChunks", "activities", "files"];

// The keys of these stores are [source, number], and an array comes after every number.
const allOf = (source) => IDBKeyRange.bound([source], [source, []]);
const newRevision = () => `${Date.now()}-${Math.random()}`;

// Keeps the imported data in the browser's database:
// - sources: the number of points of each source, and a revision that changes with each save
// - chunks and workoutChunks: the columns in pieces. The map does not need the workout ones
// - activities: one record each, at the index that the points refer to
// - files: what has been imported, with a key for each file that was read inside a zip
export function createStorage(name = "location-history") {
    let opening = null;

    function open() {
        opening ??= openDB(name, VERSION, {
            upgrade(db) {
                for (const store of STORES) db.createObjectStore(store);
            },
            // A newer version of the app in another tab can only change the format once this one lets go.
            blocking(currentVersion, blockedVersion, event) {
                event.target.close();
                opening = null;
            },
            terminated() { opening = null; },
        }).catch((error) => {
            opening = null;
            throw error;
        });
        return opening;
    }

    // Saves everything that change does, or nothing if it fails or the page is closed on the way.
    async function write(change) {
        const tx = (await open()).transaction(STORES, "readwrite", { durability: "strict" });
        tx.done.catch(() => {}); // reported below
        try {
            const result = await change(tx);
            await tx.done;
            return result;
        } catch (error) {
            try {
                tx.abort();
            } catch {
                // It had already stopped, and tx.error says why.
            }
            throw tx.error ?? error;
        }
    }

    return {
        // The points of a source with their revision, which is null when there are none.
        async readDataset(source, { workout = false } = {}) {
            const tx = (await open()).transaction(STORES, "readonly");
            const saved = await tx.objectStore("sources").get(source);
            if (!saved) return { ...emptyDataset(), revision: null };

            const { length, revision } = saved;
            const columns = {};
            const readColumns = async (store, names) => {
                Object.assign(columns, allocate(length, names));
                for (let start = 0; start < length; start += CHUNK_POINTS) {
                    const chunk = await tx.objectStore(store).get([source, start / CHUNK_POINTS]);
                    for (const column of names) columns[column].set(chunk[column], start);
                }
            };
            const activities = await tx.objectStore("activities").getAll(allOf(source));
            await readColumns("chunks", MAP_NAMES);
            if (workout) await readColumns("workoutChunks", WORKOUT_NAMES);
            return { length, columns, activities, revision };
        },

        // Saves an import. Each change is { source, dataset, replaces }, where the dataset has the points
        // that were read with revision "replaces" and new ones, and its new activities come last.
        // Returns false without saving if another tab has changed the source since it was read.
        save({ changes, files }) {
            return write(async (tx) => {
                const sources = tx.objectStore("sources");
                for (const { source, replaces } of changes) {
                    if (((await sources.get(source))?.revision ?? null) !== replaces) return false;
                }
                for (const { source, dataset: { length, columns, activities } } of changes) {
                    const oldActivities = (await sources.get(source))?.activities ?? 0;
                    for (let start = 0; start < length; start += CHUNK_POINTS) {
                        const key = [source, start / CHUNK_POINTS];
                        // Copies of the piece, as saving a view would save everything behind it.
                        const cut = (names) => Object.fromEntries(
                            names.map((column) => [column, columns[column].slice(start, start + CHUNK_POINTS)])
                        );
                        // Waiting for each keeps only one copy in memory.
                        await tx.objectStore("chunks").put(cut(MAP_NAMES), key);
                        await tx.objectStore("workoutChunks").put(cut(WORKOUT_NAMES), key);
                    }
                    for (let i = oldActivities; i < activities.length; i++) {
                        tx.objectStore("activities").put(activities[i], [source, i]);
                    }
                    await sources.put({ length, activities: activities.length, revision: newRevision() }, source);
                }
                for (const { key, contents, ...file } of files) {
                    const earlier = await tx.objectStore("files").get(key);
                    await tx.objectStore("files").put({
                        ...file,
                        importedAt: Date.now(),
                        contents: [...new Set([...(earlier?.contents ?? []), ...contents])],
                    }, key);
                }
                return true;
            });
        },

        // The keys of all files that have been read, also those inside zips.
        async readKnownKeys() {
            return (await (await open()).getAll("files")).flatMap(({ contents }) => contents);
        },

        // What is saved, with the latest files first.
        async readSummary() {
            const tx = (await open()).transaction(["sources", "files"], "readonly");
            const sources = await tx.objectStore("sources").getAll();
            const files = await tx.objectStore("files").getAll();
            const points = sources.reduce((sum, { length }) => sum + length, 0);
            return {
                points,
                activities: (await tx.objectStore("sources").get("activity"))?.activities ?? 0,
                bytes: points * BYTES_PER_POINT, // before the browser compresses them
                files: files
                    .map(({ name: fileName, size, importedAt }) => ({ name: fileName, size, importedAt }))
                    .sort((a, b) => b.importedAt - a.importedAt),
            };
        },

        // Empties the database instead of removing it, which would wait for other tabs to close.
        clear: () => write((tx) => Promise.all(STORES.map((store) => tx.objectStore(store).clear()))),
    };
}
