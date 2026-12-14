import { createPointStore } from "./pointStore";
import { createStorage } from "./storage";

const store = createPointStore(createStorage());

self.onmessage = async ({ data: { id, method, args } }) => {
    try {
        const result = await store[method](args);
        // Arrays in a result are made for it, so they are handed over instead of copied.
        const arrays = Object.values(result ?? {}).filter((value) => ArrayBuffer.isView(value));
        self.postMessage({ id, result }, arrays.map(({ buffer }) => buffer));
    } catch (error) {
        self.postMessage({ id, error: { name: error.name, message: error.message } });
    }
};
