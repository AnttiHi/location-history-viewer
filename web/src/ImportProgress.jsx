import React from "react";
import { plural } from "./utils/functions/plural";
import "./ImportProgress.css";

const STAGES = { sorting: "Sorting points…", saving: "Saving…" };

export default function ImportProgress({ progress: { stage, done, points }, onCancel }) {
    return (
        <>
            <progress aria-label="Import progress" value={done} />
            <span className="import-count">
                {stage === "reading" ? `${Math.floor(done * 100)}%, ${plural(points, "point", "points")}` : STAGES[stage]}
            </span>
            {stage !== "saving" && <button type="button" className="filter-link" onClick={onCancel}>Cancel</button>}
        </>
    );
}
