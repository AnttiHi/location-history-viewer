import React, { useRef, useState } from "react";
import { hexToHsv, hsvToHex } from "./utils/functions/color";

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

// The map only redraws on onCommit, since recolouring every point is too slow to do while dragging.
export default function ColorWheel({ color, label, onInput, onCommit }) {
    const [hsv, setHsv] = useState(() => hexToHsv(color));
    const hsvRef = useRef(hsv);

    const update = (next) => {
        hsvRef.current = next;
        setHsv(next);
        onInput(hsvToHex(next));
    };
    const commit = () => onCommit(hsvToHex(hsvRef.current));

    const pickFromPointer = (e) => {
        const rect = e.currentTarget.getBoundingClientRect();
        const radius = rect.width / 2;
        const x = e.clientX - rect.left - radius;
        const y = e.clientY - rect.top - radius;

        update({
            ...hsvRef.current,
            h: (Math.atan2(x, -y) * 180) / Math.PI + (x < 0 ? 360 : 0),
            s: Math.min(1, Math.hypot(x, y) / radius),
        });
    };

    const handleKeyDown = (e) => {
        const steps = {
            ArrowLeft: { h: -5 },
            ArrowRight: { h: 5 },
            ArrowDown: { s: -0.05 },
            ArrowUp: { s: 0.05 },
        };
        const step = steps[e.key];
        if (!step) return;

        e.preventDefault();
        const { h, s, v } = hsvRef.current;
        update({ h: (h + (step.h || 0) + 360) % 360, s: clamp(s + (step.s || 0), 0, 1), v });
    };

    const angle = (hsv.h * Math.PI) / 180;

    return (
        <div className="color-wheel">
            <div
                className="color-wheel__disc"
                role="slider"
                tabIndex={0}
                aria-label={`${label} hue and saturation`}
                aria-valuemin={0}
                aria-valuemax={360}
                aria-valuenow={Math.round(hsv.h)}
                aria-valuetext={hsvToHex(hsv)}
                onPointerDown={(e) => {
                    e.currentTarget.setPointerCapture(e.pointerId);
                    pickFromPointer(e);
                }}
                onPointerMove={(e) => {
                    if (e.currentTarget.hasPointerCapture(e.pointerId)) pickFromPointer(e);
                }}
                onPointerUp={commit}
                onKeyDown={handleKeyDown}
                onKeyUp={commit}
            >
                <span className="color-wheel__shade" style={{ opacity: 1 - hsv.v }} />
                <span
                    className="color-wheel__marker"
                    style={{
                        left: `${50 + 50 * hsv.s * Math.sin(angle)}%`,
                        top: `${50 - 50 * hsv.s * Math.cos(angle)}%`,
                        backgroundColor: hsvToHex(hsv),
                    }}
                />
            </div>
            <label className="layer-control">
                <span className="layer-control__label">Brightness</span>
                <span className="layer-control__value">{Math.round(hsv.v * 100)}%</span>
                <input
                    type="range"
                    min="0"
                    max="100"
                    value={Math.round(hsv.v * 100)}
                    onChange={(e) => update({ ...hsvRef.current, v: parseInt(e.target.value, 10) / 100 })}
                    onPointerUp={commit}
                    onKeyUp={commit}
                />
            </label>
        </div>
    );
}
