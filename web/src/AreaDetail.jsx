import React from "react";
import "./AreaDetail.css";

// status is "idle", "loading", "tooMany" or "failed". loadedCount is null when no area is loaded.
export default function AreaDetail({ status, count, maxPoints, loadedCount, onLoad, onClear }) {
    let message = null;
    if (status === "tooMany") {
        message = `${count.toLocaleString()} points here, zoom in to have at most ${maxPoints.toLocaleString()}`;
    } else if (status === "failed") {
        message = "Could not load this area";
    } else if (status === "idle" && loadedCount !== null) {
        message = `Full detail loaded: ${loadedCount.toLocaleString()} points`;
    }

    return (
        <div className="area-detail">
            <span role="status" className="area-detail__message">{message}</span>
            <button type="button" className="filter-link" disabled={status === "loading"} onClick={onLoad}>
                {status === "loading" ? "Loading full detail…" : "Load full detail here"}
            </button>
            {loadedCount !== null && status !== "loading" && (
                <button type="button" className="filter-link" onClick={onClear}>Clear</button>
            )}
        </div>
    );
}
