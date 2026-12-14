// Where the map gets its data. Everything outside this folder imports from here, so the
// source can change without changing the map. Each function takes one object, which
// always has a source and an abort signal, and rejects if the signal is aborted.
import * as api from "./api";
import * as local from "./local";

// Chosen when the app is built: the API, or files that the user picks and that stay in the browser.
export const isLocal = import.meta.env.VITE_DATA_SOURCE === "local";

export const getDateRange = isLocal ? local.getDateRange : api.getDateRange;
export const getTypes = isLocal ? local.getTypes : api.getTypes;
export const getCount = isLocal ? local.getCount : api.getCount;
export const getPoints = isLocal ? local.getPoints : api.getPoints;

// Only for local data, see local/index.js.
export const importFiles = isLocal ? local.importFiles : null;
export const getStart = isLocal ? local.getStart : null;
export const openExample = isLocal ? local.openExample : null;
export const closeExample = isLocal ? local.closeExample : null;
export const getStoredData = isLocal ? local.getStoredData : null;
export const deleteStoredData = isLocal ? local.deleteStoredData : null;
