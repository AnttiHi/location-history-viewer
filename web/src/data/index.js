// Where the map gets its data: a worker that holds the points and saves them in the browser. Each function
// takes one object, which can have an abort signal, and rejects if that is aborted.
import { buffersOf } from "./columns";
import dataWorkerUrl from "./dataWorker.js?worker&url";
import importWorkerUrl from "./importWorker.js?worker&url";

const WORKER_START_LIMIT = 30000;

let dataWorker = null;
let lastId = 0;
const waiting = new Map();

// Errors keep their name on the way from a worker, as that tells when the storage is full.
const toError = ({ name, message }) => Object.assign(new Error(message), { name });

// The rules about where the page may connect only hold in workers that start from the page itself, not from a
// file. They have to hold there, as the workers are what reads the files.
function startWorker(url) {
    const script = `import ${JSON.stringify(new URL(url, import.meta.url).href)};`;
    const address = URL.createObjectURL(new Blob([script], { type: "text/javascript" }));
    return new Worker(address, { type: "module" });
}

function startDataWorker() {
    const worker = startWorker(dataWorkerUrl);
    worker.onmessage = ({ data: { id, result, error } }) => {
        const request = waiting.get(id);
        if (!request) return; // cancelled
        if (error === undefined) request.resolve(result);
        else request.reject(toError(error));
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
// What the map draws: { id, length, step, positions, times, types, typeNames, detailed }, see drawing.js.
export const getDrawing = query("getDrawing");
export const findArea = query("findArea");

// About a drawing with the given id. They return null when it has been replaced.
export const getLines = query("getLines");
export const findPoint = query("findPoint");
export const getActivity = query("getActivity");
export const forgetOlder = query("forgetOlder");

// What the map should show first: { source, bounds }, or null when there is no data.
export const getStart = query("getStart");

// Shows invented activities without saving them, until the example is closed.
export async function openExample({ signal }) {
    const response = await fetch(`${import.meta.env.BASE_URL}example.zip`, { signal });
    if (!response.ok) throw new Error(`The example could not be loaded: ${response.status}`);

    const file = new File([await response.blob()], "example.zip");
    const { datasets } = await readFiles({ files: [file] }, () => {}, signal);
    await ask("openPreview", datasets, { signal, transfer: Object.values(datasets).flatMap(buffersOf) });
}

export const closeExample = () => ask("closePreview", {});

// What is saved: { points, activities, bytes, files: [{ name, size, importedAt }], isProtected }.
// The browser may delete it when space runs low, unless isProtected.
export async function getStoredData({ signal }) {
    const [summary, space, isProtected] = await Promise.all([
        ask("getSummary", {}, { signal }),
        getSpace(),
        navigator.storage?.persisted?.().catch(() => false) ?? false,
    ]);
    return { ...summary, bytes: space?.usage ?? summary.bytes, isProtected };
}

export const deleteStoredData = () => ask("deleteAll", {});

// How much the app uses and may use, or null where browsers do not tell, such as on http addresses.
async function getSpace() {
    try {
        return await navigator.storage.estimate();
    } catch {
        return null;
    }
}

function readFiles(message, onProgress, signal) {
    let ready = false;
    let timer;
    const worker = startWorker(importWorkerUrl);
    return new Promise((resolve, reject) => {
        signal.throwIfAborted();
        signal.addEventListener("abort", () => reject(signal.reason), { once: true });
        const failToStart = () => reject(toError({ name: "WorkerStartError", message: "The import worker did not start" }));
        // Firefox does not tell when something the worker needs could not be loaded, such as when it is blocked.
        timer = setTimeout(failToStart, WORKER_START_LIMIT);
        worker.onmessage = ({ data: { ready: started, progress, result, error } }) => {
            ready = true;
            clearTimeout(timer);
            if (started) return;
            if (progress) onProgress(progress);
            else if (error === undefined) resolve(result);
            else reject(toError(error));
        };
        worker.onerror = (event) => (ready ? reject(new Error(event.message || "The import stopped")) : failToStart());
        worker.postMessage(message);
    }).finally(() => {
        clearTimeout(timer);
        worker.terminate();
    });
}

// Reads files and saves their points with the ones already there. Cancelling or failing leaves those
// as they were. The error is a QuotaExceededError when there is too little space.
// onProgress gets { stage: "reading" | "sorting" | "saving", done: 0 to 1, points }, and cancelling
// has no effect once it is saving.
// Returns { added, found, sources, read, broken, unsupported, withoutPosition, alreadyImported }, where
// added leaves out duplicates and sources are those that points were found for.
export async function importFiles({ files, onProgress, signal }) {
    const [knownKeys, space] = await Promise.all([ask("getKnownKeys", {}, { signal }), getSpace()]);
    // Where the space is not known, saving fails if there is too little.
    const maxBytes = space ? space.quota - space.usage : Infinity;
    const { datasets, files: filesRead, stats } = await readFiles({ files, knownKeys, maxBytes }, onProgress, signal);
    const found = Object.values(datasets).reduce((sum, { length }) => sum + length, 0);
    const sources = Object.keys(datasets);
    if (filesRead.length === 0) return { added: 0, found, sources, ...stats };

    onProgress({ stage: "saving", done: 1, points: found });
    const { added } = await ask("add", { datasets, files: filesRead }, { transfer: Object.values(datasets).flatMap(buffersOf) });
    // Not waited for, as some browsers ask the user.
    if (added > 0) navigator.storage?.persist?.().catch(() => {});
    return { added, found, sources, ...stats };
}
