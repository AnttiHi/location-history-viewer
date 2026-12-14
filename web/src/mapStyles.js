// The background maps, which come from Mapbox.
export const MAP_STYLES = {
    dark: { label: "Dark", url: "mapbox://styles/mapbox/dark-v11" },
    light: { label: "Light", url: "mapbox://styles/mapbox/light-v11" },
    streets: { label: "Streets", url: "mapbox://styles/mapbox/streets-v12" },
    satellite: { label: "Satellite", url: "mapbox://styles/mapbox/satellite-v9" },
};

export const DEFAULT_MAP_STYLE = "dark";

// Earlier versions saved the address of the style, such as mapbox://styles/mapbox/light-v11.
export function toMapStyle(saved) {
    if (Object.hasOwn(MAP_STYLES, saved)) return saved;
    return Object.keys(MAP_STYLES).find((id) => MAP_STYLES[id].url === saved) ?? DEFAULT_MAP_STYLE;
}
