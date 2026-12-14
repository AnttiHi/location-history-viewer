import React from "react";
import "./LoadingDialog.css";

export default function LoadingDialog({ loaded, total, failed }) {
    return (
        <div className="loading-dialog" role="status">
            <div className="loading-dialog__title">{failed ? "Could not load all points" : "Loading points"}</div>
            <div className="loading-dialog__count">
                {loaded.toLocaleString()} / {total === null ? "?" : total.toLocaleString()}
            </div>
        </div>
    );
}
