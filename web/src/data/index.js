// Where the map gets its data. Everything outside this folder imports from here, so the
// source can change without changing the map. Each function takes one object, which can
// have an abort signal, and rejects if that is aborted.
import * as api from "./api";
import * as local from "./local";

// Chosen when the app is built: the API, or files that the user picks and that stay in the browser.
export const isLocal = import.meta.env.VITE_DATA_SOURCE === "local";

export const getDateRange = isLocal ? local.getDateRange : api.getDateRange;
export const getTypes = isLocal ? local.getTypes : api.getTypes;

// What the map draws: { id, length, step, positions, times, types, typeNames, detailed }, see drawing.js.
// Only the API calls onProgress, with { loaded, total }.
export const getDrawing = isLocal ? local.getDrawing : api.getDrawing;
export const findArea = isLocal ? local.findArea : api.findArea;

// About a drawing with the given id. They return null when it has been replaced.
export const getLines = isLocal ? local.getLines : api.getLines;
export const findPoint = isLocal ? local.findPoint : api.findPoint;
export const getActivity = isLocal ? local.getActivity : api.getActivity;
export const forgetOlder = isLocal ? local.forgetOlder : api.forgetOlder;

// Only for local data, see local/index.js.
export const importFiles = isLocal ? local.importFiles : null;
export const getStart = isLocal ? local.getStart : null;
export const openExample = isLocal ? local.openExample : null;
export const closeExample = isLocal ? local.closeExample : null;
export const getStoredData = isLocal ? local.getStoredData : null;
export const deleteStoredData = isLocal ? local.deleteStoredData : null;
