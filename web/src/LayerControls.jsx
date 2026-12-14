import React, { useEffect, useState } from "react";
import ControlMenu, { Switch } from "./ControlMenu";

const MAP_STYLES = {
    Dark: "mapbox://styles/mapbox/dark-v11",
    Light: "mapbox://styles/mapbox/light-v11",
    Satellite: "mapbox://styles/mapbox/satellite-v9",
};

// Opacity starts at 1: a layer that should not be seen is switched off, not drawn at 0.
const OPACITY = { key: "opacity", label: "Opacity", min: 1, max: 100, step: 1, format: (v) => `${v}%` };

const LAYERS = [
    { id: "map", label: "Map", sliders: [OPACITY], hasStylePicker: true },
    {
        id: "points",
        label: "Points",
        sliders: [OPACITY, { key: "size", label: "Size", min: 0.2, max: 10, step: 0.2, format: (v) => v.toFixed(1) }],
    },
    {
        id: "lines",
        label: "Lines",
        sliders: [OPACITY, { key: "width", label: "Width", min: 0.2, max: 5, step: 0.2, format: (v) => v.toFixed(1) }],
    },
    {
        id: "heatmap",
        label: "Heatmap",
        sliders: [
            OPACITY,
            { key: "radius", label: "Radius", min: 1, max: 50, step: 1, format: (v) => `${v}px` },
            { key: "intensity", label: "Intensity", min: 0, max: 5, step: 0.1, format: (v) => v.toFixed(1) },
            { key: "threshold", label: "Threshold", min: 0, max: 1, step: 0.01, format: (v) => v.toFixed(2) },
        ],
    },
];

function LayerMenu({ layer, settings, onChange, open, onToggle }) {
    return (
        <ControlMenu
            id={layer.id}
            label={layer.label}
            summary={settings.visible ? `${settings.opacity}%` : "Off"}
            open={open}
            onToggle={onToggle}
            off={!settings.visible}
            action={
                <Switch
                    label={`Show ${layer.label}`}
                    checked={settings.visible}
                    onChange={(visible) => onChange(layer.id, { visible })}
                />
            }
        >
            {layer.sliders.map(({ key, label, min, max, step, format }) => (
                <label key={key} className="layer-control">
                    <span className="layer-control__label">{label}</span>
                    <span className="layer-control__value">{format(settings[key])}</span>
                    <input
                        type="range"
                        min={min}
                        max={max}
                        step={step}
                        value={settings[key]}
                        onChange={(e) => onChange(layer.id, { [key]: parseFloat(e.target.value) })}
                    />
                </label>
            ))}
            {layer.hasStylePicker && (
                <label className="layer-control">
                    <span className="layer-control__label">Style</span>
                    <select value={settings.style} onChange={(e) => onChange(layer.id, { style: e.target.value })}>
                        {Object.entries(MAP_STYLES).map(([label, value]) => (
                            <option key={value} value={value}>{label}</option>
                        ))}
                    </select>
                </label>
            )}
        </ControlMenu>
    );
}

export default function LayerControls({ layers, onChange, openMenus, onToggleMenu, before, after }) {
    // Only small screens have the button and hide the controls until it is pressed.
    const [shown, setShown] = useState(false);

    useEffect(() => {
        if (!shown) return undefined;

        const closeOnEscape = (e) => {
            if (e.key === "Escape") setShown(false);
        };

        document.addEventListener("keydown", closeOnEscape);
        return () => document.removeEventListener("keydown", closeOnEscape);
    }, [shown]);

    return (
        <>
            <button
                type="button"
                className="map-button layer-controls-toggle"
                aria-label="Layers and filters"
                aria-expanded={shown}
                aria-controls="layer-controls"
                onClick={() => setShown((prev) => !prev)}
            >
                <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <path d={shown ? "M6 6l12 12M18 6L6 18" : "M12 3l9 5-9 5-9-5zM3 12.5l9 5 9-5M3 17l9 5 9-5"} />
                </svg>
            </button>
            <div id="layer-controls" className={`layer-controls${shown ? " layer-controls--shown" : ""}`}>
                {before}
                <div className="layer-controls__group">
                    {LAYERS.map((layer) => (
                        <LayerMenu
                            key={layer.id}
                            layer={layer}
                            settings={layers[layer.id]}
                            onChange={onChange}
                            open={Boolean(openMenus[layer.id])}
                            onToggle={onToggleMenu}
                        />
                    ))}
                </div>
                {after}
            </div>
        </>
    );
}
