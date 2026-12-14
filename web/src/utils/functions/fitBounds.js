// Pixels across the whole world at zoom 0.
const WORLD_SIZE = 512;

const toX = (lng) => (lng + 180) / 360;
const toY = (lat) => (1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2;
const toLat = (y) => (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI;

// The view of a map of the given size in pixels that shows all of [west, south, east, north],
// with padding to the sides and above and below.
export function fitBounds([west, south, east, north], { width, height, padding = [0, 0], maxZoom }) {
    const [left, right, top, bottom] = [toX(west), toX(east), toY(north), toY(south)];
    const zoomFor = (pixels, share) => Math.log2(Math.max(1, pixels) / (share * WORLD_SIZE));
    return {
        longitude: (west + east) / 2,
        latitude: toLat((top + bottom) / 2),
        // A single point has no size, so it would be zoomed in without end.
        zoom: Math.max(0, Math.min(maxZoom, zoomFor(width - 2 * padding[0], right - left), zoomFor(height - 2 * padding[1], bottom - top))),
    };
}
