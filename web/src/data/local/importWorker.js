import { buffersOf } from "./columns";
import { importFiles } from "./importFiles";

// Runs one import. It is started for each one and stopped afterwards, which also frees its memory.
self.onmessage = async ({ data: files }) => {
    try {
        const result = await importFiles(files, (progress) => self.postMessage({ progress }));
        self.postMessage({ result }, Object.values(result.datasets).flatMap(buffersOf));
    } catch (error) {
        self.postMessage({ error: error.message });
    }
};
