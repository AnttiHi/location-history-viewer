// The API runs on the machine that served the page, which is not localhost when opened from a phone.
// A secure page cannot use the plain HTTP address, so the HTTPS server passes these on to the API.
const API_URL = window.location.protocol === "https:"
    ? `${window.location.origin}/api`
    : `http://${window.location.hostname}:3001`;

async function fetchJson(path, params, signal) {
    const response = await fetch(`${API_URL}${path}?${new URLSearchParams(params)}`, { signal });
    if (!response.ok) throw new Error(`Request to ${path} failed: ${response.status}`);
    const body = await response.json();
    signal.throwIfAborted();
    return body;
}

// The API returns every point everywhere when these are left out.
function selectionParams({ source, maxPoints = null, bounds = null }) {
    const params = { source };
    if (maxPoints !== null) params.max_points = maxPoints;
    if (bounds !== null) [params.minLng, params.minLat, params.maxLng, params.maxLat] = bounds;
    return params;
}

// { first_timestamp, last_timestamp }, both null when there are no points.
export function getDateRange({ source, signal }) {
    return fetchJson("/timestamps", { source }, signal);
}

// [{ type, count }], largest first.
export function getTypes({ source, signal }) {
    return fetchJson("/locations/types", { source }, signal);
}

// { count, step }: how many points getPoints returns in total for the same selection, which
// is every step-th point. Bounds are [minLng, minLat, maxLng, maxLat].
export function getCount({ signal, ...selection }) {
    return fetchJson("/locations/count", selectionParams(selection), signal);
}

// One page of points in time order. Pages start from 1, and the last one is not full.
export function getPoints({ page, limit, signal, ...selection }) {
    return fetchJson("/locations", { ...selectionParams(selection), page, limit }, signal);
}
