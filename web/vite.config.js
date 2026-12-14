import { appendFile, readFile, readdir } from "node:fs/promises";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

const LICENSES = "licenses.md";
// The second address receives usage data from the map.
const MAP_SOURCES = "https://api.mapbox.com https://events.mapbox.com";

// Where the page may load things from and connect to, so that the browser stops anything that would send data elsewhere.
const CONTENT_SECURITY_POLICY = [
    "default-src 'none'",
    "script-src 'self' 'wasm-unsafe-eval'", // some zips are unpacked with WebAssembly
    "worker-src 'self' blob:",
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    `connect-src 'self' ${MAP_SOURCES}`,
    "manifest-src 'self'",
    "base-uri 'none'",
    "form-action 'none'",
].join("; ");

// Only in the built site, as the development server needs scripts inside the page.
const contentSecurityPolicy = {
    name: "content-security-policy",
    apply: "build",
    transformIndexHtml: () => [{
        tag: "meta",
        attrs: { "http-equiv": "Content-Security-Policy", content: CONTENT_SECURITY_POLICY },
        injectTo: "head-prepend",
    }],
};

// Vite only lists the licences of packages outside the workers, so those inside are added.
const WORKER_PACKAGES = ["@zip.js/zip.js", "idb", "saxes"];
const workerLicenses = {
    name: "worker-licenses",
    apply: "build",
    async writeBundle({ dir }) {
        for (const name of [...WORKER_PACKAGES, "xmlchars"]) {
            const folder = `node_modules/${name}`;
            const file = (await readdir(folder)).find((entry) => /^licen[cs]e/i.test(entry));
            const { version, license } = JSON.parse(await readFile(`${folder}/package.json`, "utf8"));
            const text = file ? await readFile(`${folder}/${file}`, "utf8") : "";
            await appendFile(`${dir}/${LICENSES}`, `\n## ${name} - ${version} (${license})\n\n${text}`);
        }
    },
};

export default defineConfig({
    plugins: [react(), contentSecurityPolicy, workerLicenses],
    // The site works at any address, also in a subfolder as on GitHub Pages.
    base: "./",
    build: {
        rollupOptions: { input: ["index.html", "privacy.html"] },
        license: { fileName: LICENSES },
    },
    // Only the workers use these. Found while they run, they would make the page reload.
    optimizeDeps: { include: WORKER_PACKAGES },
    worker: { format: "es" },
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
