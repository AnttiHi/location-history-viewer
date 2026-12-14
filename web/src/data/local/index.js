// The same functions as the API, answered by a worker that holds the imported points.
import { buffersOf } from "./columns";

let dataWorker = null;
let lastId = 0;
const waiting = new Map();

function startDataWorker() {
    const worker = new Worker(new URL("./dataWorker.js", import.meta.url), { type: "module" });
    worker.onmessage = ({ data: { id, result, error } }) => {
        const request = waiting.get(id);
        if (!request) return; // cancelled
        if (error === undefined) request.resolve(result);
        else request.reject(new Error(error));
    };
    worker.onerror = (event) => {
        const error = new Error(event.message || "The data worker stopped");
        for (const request of [...waiting.values()]) request.reject(error);
    };
    return worker;
}

function ask(method, args, { signal, transfer = [] } = {}) {
    return new Promise((resolve, reject) => {
        signal?.throwIfAborted();
        dataWorker ??= startDataWorker();
        const id = ++lastId;
        const cancel = () => settle(reject)(signal.reason);
        const settle = (finish) => (value) => {
            waiting.delete(id);
            signal?.removeEventListener("abort", cancel);
            finish(value);
        };
        waiting.set(id, { resolve: settle(resolve), reject: settle(reject) });
        signal?.addEventListener("abort", cancel);
        dataWorker.postMessage({ id, method, args }, transfer);
    });
}

const query = (method) => ({ signal, ...args }) => ask(method, args, { signal });

export const getDateRange = query("getDateRange");
export const getTypes = query("getTypes");
export const getCount = query("getCount");
export const getPoints = query("getPoints");

function readFiles(files, onProgress, signal) {
    const worker = new Worker(new URL("./importWorker.js", import.meta.url), { type: "module" });
    return new Promise((resolve, reject) => {
        signal.throwIfAborted();
        signal.addEventListener("abort", () => reject(signal.reason), { once: true });
        worker.onmessage = ({ data: { progress, result, error } }) => {
            if (progress) onProgress(progress);
            else if (error === undefined) resolve(result);
            else reject(new Error(error));
        };
        worker.onerror = (event) => reject(new Error(event.message || "The import stopped"));
        worker.postMessage(files);
    }).finally(() => worker.terminate());
}

// Reads files and adds their points to the ones already there. Cancelling leaves those as they were.
// onProgress gets { stage: "reading" | "sorting", done: 0 to 1, points }.
// Returns { added, found, read, broken, unsupported, withoutPosition }, where added leaves out duplicates.
export async function importFiles({ files, onProgress, signal }) {
    const { datasets, stats } = await readFiles(files, onProgress, signal);
    const found = Object.values(datasets).reduce((sum, { length }) => sum + length, 0);
    // From here on it cannot be cancelled, as the points would be added anyway.
    const { added } = await ask("add", datasets, { transfer: Object.values(datasets).flatMap(buffersOf) });
    return { added, found, ...stats };
}
