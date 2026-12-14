import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
    plugins: [react()],
    // Only the workers use these. Found while they run, they would make the page reload.
    optimizeDeps: { include: ["@zip.js/zip.js", "idb", "saxes"] },
    // Browsers save the data for one address, so the ports always stay the same.
    server: { port: 5173, strictPort: true },
    // The computer can be opened from a phone by any name it has on the network.
    preview: { port: 5174, strictPort: true, allowedHosts: true },
    test: {
        environment: "jsdom",
        globals: true,
        mockReset: true,
        // Components are removed before a test file's own clean-up takes away what they use.
        sequence: { hooks: "list" },
        setupFiles: "./src/setupTests.js",
    },
});
