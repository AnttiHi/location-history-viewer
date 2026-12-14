import React, { useEffect, useRef, useState } from "react";
import ColorWheel from "./ColorWheel";
import ControlMenu, { Switch } from "./ControlMenu";
import { defaultActivityColor } from "./utils/functions/color";
import "./FilterControls.css";

const COMMIT_DELAY = 400;

// Typing a date passes through many valid dates, so filtering waits for a pause.
function DateField({ label, value, min, max, onCommit }) {
    const [draft, setDraft] = useState(value);
    const timer = useRef(null);

    useEffect(() => setDraft(value), [value]);
    useEffect(() => () => clearTimeout(timer.current), []);

    return (
        <label className="layer-control">
            <span className="layer-control__label">{label}</span>
            <input
                type="date"
                value={draft}
                min={min}
                max={max}
                onChange={(e) => {
                    const next = e.target.value;
                    setDraft(next);
                    clearTimeout(timer.current);
                    timer.current = setTimeout(() => onCommit(next), COMMIT_DELAY);
                }}
                onBlur={() => {
                    clearTimeout(timer.current);
                    onCommit(draft);
                }}
            />
        </label>
    );
}

export function DateMenu({ dateRange, limits, onChange, open, onToggle }) {
    const hasFilter = Boolean(dateRange.from || dateRange.to);
    const from = dateRange.from || limits.min;
    const to = dateRange.to || limits.max;

    // A date at or past the edge of the data means no limit on that side.
    const commitFrom = (next) => onChange({ from: !next || (limits.min && next <= limits.min) ? "" : next });
    const commitTo = (next) => onChange({ to: !next || (limits.max && next >= limits.max) ? "" : next });

    return (
        <ControlMenu
            id="dates"
            label="Dates"
            summary={hasFilter ? "Filtered" : "All"}
            open={open}
            onToggle={onToggle}
        >
            <DateField label="From" value={from} min={limits.min} max={to} onCommit={commitFrom} />
            <DateField label="To" value={to} min={from} max={limits.max} onCommit={commitTo} />
            {hasFilter && (
                <button type="button" className="filter-link" onClick={() => onChange({ from: "", to: "" })}>
                    Show all dates
                </button>
            )}
        </ControlMenu>
    );
}

function ActivityRow({ activity, shown, color, onShownChange, onColorChange, wheelOpen, onWheelToggle }) {
    const [draft, setDraft] = useState(null);
    const { type, count } = activity;
    const label = type.replace(/_/g, " ");

    return (
        <div className="activity">
            <div className="activity__row">
                <button
                    type="button"
                    className="activity__swatch"
                    style={{ backgroundColor: draft || color }}
                    aria-label={`Choose ${label} colour`}
                    aria-expanded={wheelOpen}
                    onClick={() => onWheelToggle(type)}
                />
                <span className={`activity__name${shown ? "" : " activity__name--off"}`}>{label}</span>
                <span className="activity__count">{count.toLocaleString()}</span>
                <Switch label={`Show ${label}`} checked={shown} onChange={(next) => onShownChange(type, next)} />
            </div>
            {wheelOpen && (
                <ColorWheel
                    color={color}
                    label={label}
                    onInput={setDraft}
                    onCommit={(next) => {
                        onColorChange(type, next);
                        setDraft(null);
                    }}
                />
            )}
        </div>
    );
}

export function ActivityMenu({ activities, hidden, colors, onHiddenChange, onColorChange, open, onToggle }) {
    const [wheelFor, setWheelFor] = useState(null);
    const list = activities || [];
    const shownCount = list.filter(({ type }) => !hidden.includes(type)).length;

    return (
        <ControlMenu
            id="activities"
            label="Activities"
            summary={activities ? `${shownCount} of ${list.length}` : ""}
            open={open}
            onToggle={onToggle}
        >
            {list.length > 0 && (
                <div className="filter-links">
                    <button type="button" className="filter-link" onClick={() => onHiddenChange([])}>Show all</button>
                    <button type="button" className="filter-link" onClick={() => onHiddenChange(list.map(({ type }) => type))}>Hide all</button>
                </div>
            )}
            {activities && list.length === 0 && <div className="layer-control__label">No activity types found</div>}
            <div className="activity-list">
                {list.map((activity) => (
                    <ActivityRow
                        key={activity.type}
                        activity={activity}
                        shown={!hidden.includes(activity.type)}
                        color={colors[activity.type] || defaultActivityColor(activity.type)}
                        onShownChange={(type, shown) =>
                            onHiddenChange(shown ? hidden.filter((t) => t !== type) : [...hidden, type])
                        }
                        onColorChange={onColorChange}
                        wheelOpen={wheelFor === activity.type}
                        onWheelToggle={(type) => setWheelFor((prev) => (prev === type ? null : type))}
                    />
                ))}
            </div>
        </ControlMenu>
    );
}
