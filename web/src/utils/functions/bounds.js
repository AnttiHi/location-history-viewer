// Bounds are [west, south, east, north] in degrees.
export const containsBounds = (outer, inner) => (
    outer[0] <= inner[0] && outer[1] <= inner[1] && outer[2] >= inner[2] && outer[3] >= inner[3]
);

// Adds the given share of the width and height to each side.
export function padBounds([west, south, east, north], share) {
    const [x, y] = [(east - west) * share, (north - south) * share];
    return [west - x, south - y, east + x, north + y];
}
