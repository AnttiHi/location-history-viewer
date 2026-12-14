import React, { useEffect, useRef, useState } from "react";
import { Switch } from "./ControlMenu";
import "./SettingsMenu.css";

export default function SettingsMenu({ settings, onChange, children }) {
    const [open, setOpen] = useState(false);
    const rootRef = useRef(null);

    useEffect(() => {
        if (!open) return undefined;

        const closeOnOutsidePress = (e) => {
            if (!rootRef.current.contains(e.target)) setOpen(false);
        };
        const closeOnEscape = (e) => {
            if (e.key === "Escape") setOpen(false);
        };

        document.addEventListener("pointerdown", closeOnOutsidePress);
        document.addEventListener("keydown", closeOnEscape);
        return () => {
            document.removeEventListener("pointerdown", closeOnOutsidePress);
            document.removeEventListener("keydown", closeOnEscape);
        };
    }, [open]);

    return (
        <div className="settings" ref={rootRef}>
            <button
                type="button"
                className="map-button"
                aria-label="Settings"
                aria-expanded={open}
                onClick={() => setOpen((prev) => !prev)}
            >
                <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                    <circle cx="12" cy="12" r="3" />
                    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-2.82 1.17V21a2 2 0 0 1-4 0v-.09a1.65 1.65 0 0 0-2.82-1.17l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0-1.17-2.82H3a2 2 0 0 1 0-4h.09a1.65 1.65 0 0 0 1.17-2.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 2.82-1.17V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 2.82 1.17l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0 1.17 2.82H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
                </svg>
            </button>
            {open && (
                <div className="settings__panel" role="group" aria-label="Settings">
                    <div className="settings__title">Settings</div>
                    <div className="settings__row">
                        <div>
                            <div>Low performance mode</div>
                            <div className="settings__hint">
                                {settings.lowPerformance ? "Showing all points only when zoomed in" : "Showing all points"}
                            </div>
                        </div>
                        <Switch
                            label="Low performance mode"
                            checked={settings.lowPerformance}
                            onChange={(lowPerformance) => onChange({ lowPerformance })}
                        />
                    </div>
                    <div className="settings__row">
                        <div>
                            <div>Location history</div>
                            <div className="settings__hint">
                                {settings.useLocationHistory ? "Showing location history" : "Showing activities"}
                            </div>
                        </div>
                        <Switch
                            label="Use location history"
                            checked={settings.useLocationHistory}
                            onChange={(useLocationHistory) => onChange({ useLocationHistory })}
                        />
                    </div>
                    <div className="settings__row">
                        <div>
                            <div>Highlight on hover</div>
                            <div className="settings__hint">
                                {settings.highlightOnHover ? "Hover or click highlights a path" : "Only clicking highlights a path"}
                            </div>
                        </div>
                        <Switch
                            label="Highlight on hover"
                            checked={settings.highlightOnHover}
                            onChange={(highlightOnHover) => onChange({ highlightOnHover })}
                        />
                    </div>
                    {children}
                    <a className="settings__link" href="privacy.html" target="_blank">Privacy</a>
                </div>
            )}
        </div>
    );
}
