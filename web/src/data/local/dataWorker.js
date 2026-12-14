import { createPointStore } from "./pointStore";

const store = createPointStore();

self.onmessage = ({ data: { id, method, args } }) => {
    try {
        self.postMessage({ id, result: store[method](args) });
    } catch (error) {
        self.postMessage({ id, error: error.message });
    }
};
