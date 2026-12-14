const EDGE = 1024 * 1024;

// Recognises a file that has been imported before, without reading all of it.
// Do not call this a fingerprint: ad blockers stop scripts with that name.
export async function getFileKey(file) {
    // Browsers only offer hashing on https and localhost.
    if (!globalThis.crypto?.subtle) return `${file.size}-${file.lastModified}-${file.name}`;

    const edges = new Blob([file.slice(0, EDGE), file.slice(Math.max(EDGE, file.size - EDGE))]);
    const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", await edges.arrayBuffer()));
    return `${file.size}-${Array.from(hash, (byte) => byte.toString(16).padStart(2, "0")).join("")}`;
}
