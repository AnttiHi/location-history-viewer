// Where the map gets its data. Everything outside this folder imports from here, so the
// source can change without changing the map. Each function takes one object, which
// always has a source and an abort signal, and rejects if the signal is aborted.
export { getCount, getDateRange, getPoints, getTypes } from "./api";
