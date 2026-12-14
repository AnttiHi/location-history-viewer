import React from "react";
import "./LoadingDialog.css";

export default function LoadingDialog({ failed }) {
    return (
        <div className="loading-dialog" role="status">
            <div className="loading-dialog__title">
                {failed ? "The points could not be loaded. Reload the page to try again." : "Loading points"}
            </div>
        </div>
    );
}
