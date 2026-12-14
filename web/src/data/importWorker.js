import { buffersOf } from "./columns";
import { importFiles } from "./importFiles";

// Runs one import. It is started for each one and stopped afterwards, which also frees its memory.
self.onmessage = async ({ data: { files, ...options } }) => {
    try {
        const result = await importFiles(files, { ...options, onProgress: (progress) => self.postMessage({ progress }) });
        self.postMessage({ result }, Object.values(result.datasets).flatMap(buffersOf));
    } catch (error) {
        self.postMessage({ error: { name: error.name, message: error.message } });
    }
};

self.postMessage({ ready: true });
