import React, { useEffect, useRef, useState } from "react";
import { importFiles } from "./data";
import { plural } from "./utils/functions/plural";
import "./ImportPanel.css";

const STAGES = { sorting: "Sorting points…", saving: "Saving…" };

const FAILURES = {
    QuotaExceededError: "There is not enough storage space, so nothing was added. Free up space on this device and try again.",
    WorkerStartError: "The import could not start. Reload the page. If that does not help, an ad blocker may be stopping it.",
    VersionError: "This page is out of date. Reload it and try again.",
};

function describe({ added, found, read, broken, alreadyImported }) {
    const skipped = broken > 0 ? ` ${plural(broken, "file was", "files were")} broken and skipped.` : "";
    if (added > 0) return `Added ${plural(added, "point", "points")}.${skipped}`;
    if (found > 0 || alreadyImported > 0) return `Everything in these files was already here.${skipped}`;
    if (read > 0) return `These files have no activities with both a route and times.${skipped}`;
    if (broken > 0) return "These files could not be read. They may be damaged.";
    return "No activities or location history found. Choose a Google Takeout zip, or .tcx, .gpx, .fit, .kml or .json files.";
}

// Lets the user pick files to import. onImported is called when there are new points.
// onShowLocationHistory is left out when the map already shows it instead of activities.
export default function ImportPanel({ onImported, onShowLocationHistory }) {
    const [progress, setProgress] = useState(null);
    const [message, setMessage] = useState("");
    const [hasNewHistory, setHasNewHistory] = useState(false);
    const controller = useRef(null);
    const input = useRef(null);

    useEffect(() => () => controller.current?.abort(), []);

    const dismiss = () => {
        setMessage("");
        setHasNewHistory(false);
    };

    const start = async (files) => {
        const { signal } = (controller.current = new AbortController());
        dismiss();
        setProgress({ stage: "reading", done: 0, points: 0 });
        try {
            const result = await importFiles({ files, onProgress: setProgress, signal });
            setMessage(describe(result));
            setHasNewHistory(result.added > 0 && result.sources.includes("location_history"));
            if (result.added > 0) onImported();
        } catch (error) {
            if (signal.aborted) {
                setMessage("Import cancelled");
            } else {
                console.error(error);
                setMessage(FAILURES[error.name] ?? "The import failed, so nothing was added. The files may be too large for this device.");
            }
        }
        setProgress(null);
    };

    const handleChange = (e) => {
        const files = [...e.target.files];
        // Lets the same file be picked again.
        e.target.value = "";
        if (files.length > 0) start(files);
    };

    return (
        <div className="import-panel">
            <span role="status" className="import-panel__message">
                {progress ? "Importing. Keep this page open." : message}
            </span>
            {progress ? (
                <>
                    <progress aria-label="Import progress" value={progress.done} />
                    <span className="import-panel__count">
                        {progress.stage === "reading"
                            ? `${Math.floor(progress.done * 100)}%, ${plural(progress.points, "point", "points")}`
                            : STAGES[progress.stage]}
                    </span>
                    {progress.stage !== "saving" && (
                        <button type="button" className="filter-link" onClick={() => controller.current.abort()}>Cancel</button>
                    )}
                </>
            ) : (
                <>
                    <input ref={input} type="file" multiple hidden aria-label="Files to import" onChange={handleChange} />
                    {hasNewHistory && onShowLocationHistory ? (
                        <button
                            type="button"
                            className="filter-link"
                            onClick={() => {
                                dismiss();
                                onShowLocationHistory();
                            }}
                        >
                            Show location history
                        </button>
                    ) : (
                        <button type="button" className="filter-link" onClick={() => input.current.click()}>Import files</button>
                    )}
                    {message && (
                        <button type="button" className="import-panel__dismiss" aria-label="Dismiss" onClick={dismiss}>×</button>
                    )}
                </>
            )}
        </div>
    );
}
