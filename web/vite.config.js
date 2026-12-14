import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
    plugins: [react()],
    server: {
        port: 3000,
        strictPort: true,
        // The computer can be opened from a phone by any name it has on the network.
        allowedHosts: true,
    },
    test: {
        environment: "jsdom",
        globals: true,
        mockReset: true,
        // Components are removed before a test file's own clean-up takes away what they use.
        sequence: { hooks: "list" },
        setupFiles: "./src/setupTests.js",
    },
});
