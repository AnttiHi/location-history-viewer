import React from "react";
import { defaultActivityColor } from "./utils/functions/color";
import "./HoverTooltip.css";

const CURSOR_OFFSET = 14;
const FLIP_MARGIN = 220;
const FLIP_MARGIN_BOTTOM = 80;

export default function HoverTooltip({ point, x, y, width, height, colors }) {
    const type = point.type || "Other";
    const flipX = x > width - FLIP_MARGIN;
    const flipY = y > height - FLIP_MARGIN_BOTTOM;

    return (
        <div
            className="hover-tooltip"
            role="tooltip"
            style={{
                left: x + (flipX ? -CURSOR_OFFSET : CURSOR_OFFSET),
                top: y + (flipY ? -CURSOR_OFFSET : CURSOR_OFFSET),
                transform: `translate(${flipX ? "-100%" : "0"}, ${flipY ? "-100%" : "0"})`,
            }}
        >
            <div className="hover-tooltip__title">
                <span
                    className="hover-tooltip__swatch"
                    style={{ backgroundColor: colors[type] || defaultActivityColor(type) }}
                />
                {type.replace(/_/g, " ")}
            </div>
            <div className="hover-tooltip__time">{new Date(point.time).toLocaleString()}</div>
        </div>
    );
}
