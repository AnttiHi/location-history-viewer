import { createPointStore } from "./pointStore";
import { createStorage } from "./storage";

const store = createPointStore(createStorage());

self.onmessage = async ({ data: { id, method, args } }) => {
    try {
        self.postMessage({ id, result: await store[method](args) });
    } catch (error) {
        self.postMessage({ id, error: { name: error.name, message: error.message } });
    }
};
