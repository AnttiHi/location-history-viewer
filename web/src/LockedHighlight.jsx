import React from "react";
import "./LockedHighlight.css";

export default function LockedHighlight({ activity, onTurnOff }) {
    return (
        <div className="locked-highlight" role="status">
            <span className="locked-highlight__swatch" aria-hidden="true" />
            <span>{activity.type.replace(/_/g, " ")}</span>
            <span className="locked-highlight__date">{new Date(activity.time).toLocaleDateString()}</span>
            <button type="button" className="filter-link" onClick={onTurnOff}>Turn off</button>
        </div>
    );
}
