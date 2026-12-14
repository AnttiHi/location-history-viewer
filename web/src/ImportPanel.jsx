import React from "react";
import FileButton from "./FileButton";
import ImportProgress from "./ImportProgress";
import useImport from "./useImport";
import "./ImportPanel.css";

const SHOW_LABELS = { activity: "Show activities", location_history: "Show location history" };

// Lets the user add files to the map, which shows the given source. onImported is called when there are
// new points, and onShowSource when the user wants to see those of the other source.
export default function ImportPanel({ source, initialResult, onImported, onShowSource }) {
    const { progress, message, newSources, start, cancel, dismiss } = useImport({ onImported, initialResult });
    const otherSource = newSources.find((added) => added !== source);

    const showOther = () => {
        dismiss();
        onShowSource(otherSource);
    };

    return (
        <div className="import-panel">
            <span role="status" className="import-panel__message">
                {progress ? "Importing. Keep this page open." : message}
            </span>
            {progress && <ImportProgress progress={progress} onCancel={cancel} />}
            {!progress && otherSource && (
                <button type="button" className="filter-link" onClick={showOther}>{SHOW_LABELS[otherSource]}</button>
            )}
            {!progress && !otherSource && <FileButton className="filter-link" onPick={start}>Import files</FileButton>}
            {!progress && message && (
                <button type="button" className="import-panel__dismiss" aria-label="Dismiss" onClick={dismiss}>×</button>
            )}
        </div>
    );
}
