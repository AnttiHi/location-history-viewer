import React from "react";
import "./LayerControls.css";

export default function ControlMenu({ id, label, summary, open, onToggle, off = false, action, children }) {
    const bodyId = `control-menu-${id}`;

    return (
        <section className={`layer-menu${off ? " layer-menu--off" : ""}`}>
            <div className="layer-menu__header">
                <button
                    type="button"
                    className="layer-menu__title"
                    aria-expanded={open}
                    aria-controls={bodyId}
                    onClick={() => onToggle(id)}
                >
                    <span className={`layer-menu__chevron${open ? " layer-menu__chevron--open" : ""}`} aria-hidden="true" />
                    <span className="layer-menu__name">{label}</span>
                    <span className="layer-menu__summary">{summary}</span>
                </button>
                {action}
            </div>
            <div id={bodyId} className={`layer-menu__body${open ? " layer-menu__body--open" : ""}`}>
                <div className="layer-menu__controls">{children}</div>
            </div>
        </section>
    );
}

export function Switch({ label, checked, onChange }) {
    return (
        <label className="layer-switch">
            <input
                type="checkbox"
                role="switch"
                aria-label={label}
                checked={checked}
                onChange={(e) => onChange(e.target.checked)}
            />
            <span className="layer-switch__track" aria-hidden="true" />
        </label>
    );
}
