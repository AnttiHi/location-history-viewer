// The background maps. They come from OpenFreeMap, which needs no token. To change the map
// source, only the addresses here have to change.
export const MAP_STYLES = {
    dark: { label: "Dark", url: "https://tiles.openfreemap.org/styles/dark" },
    light: { label: "Light", url: "https://tiles.openfreemap.org/styles/positron" },
    streets: { label: "Streets", url: "https://tiles.openfreemap.org/styles/liberty" },
};

export const DEFAULT_MAP_STYLE = "dark";

// Earlier versions saved the address of a Mapbox style, such as mapbox://styles/mapbox/light-v11.
export function toMapStyle(saved) {
    if (Object.hasOwn(MAP_STYLES, saved)) return saved;
    return String(saved).includes("/light-") ? "light" : DEFAULT_MAP_STYLE;
}
