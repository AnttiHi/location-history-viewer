import React, { useEffect, useRef, useState } from "react";
import ExportGuides from "./ExportGuides";
import FileButton from "./FileButton";
import ImportProgress from "./ImportProgress";
import useImport from "./useImport";
import "./FilterControls.css";
import "./StartScreen.css";

const hasFiles = (e) => e.dataTransfer.types.includes("Files");

// What is shown instead of the map when there is no data. onImported gets the result of an import that
// added points. onShowExample gets an abort signal and resolves when the example is shown.
export default function StartScreen({ problem = "", onImported, onShowExample }) {
    const { progress, message, start, cancel } = useImport({ onImported });
    const [isDragging, setIsDragging] = useState(false);
    const [example, setExample] = useState("idle"); // idle, loading or failed
    const exampleController = useRef(null);
    const isBusy = progress !== null || example === "loading";

    useEffect(() => () => exampleController.current?.abort(), []);

    const showExample = async () => {
        const { signal } = (exampleController.current = new AbortController());
        setExample("loading");
        try {
            await onShowExample(signal);
        } catch (err) {
            if (signal.aborted) return;
            console.error(err);
            setExample("failed");
        }
    };

    // The whole screen takes files, as the browser would open one that is dropped beside the button.
    const handleDragOver = (e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        setIsDragging(true);
    };
    const handleDragLeave = (e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setIsDragging(false);
    };
    const handleDrop = (e) => {
        if (!hasFiles(e)) return;
        e.preventDefault();
        setIsDragging(false);
        const files = [...e.dataTransfer.files];
        if (!isBusy && files.length > 0) start(files);
    };

    return (
        <main className="start-screen" onDragOver={handleDragOver} onDragLeave={handleDragLeave} onDrop={handleDrop}>
            <div className="start-screen__content">
                <h1>See everywhere you have been</h1>
                <p>Your walks, runs, rides and location history from Google, Strava or Garmin, together on one map.</p>
                {problem && <p role="alert" className="start-screen__message">{problem}</p>}

                <div className={`start-screen__files${isDragging ? " start-screen__files--dragging" : ""}`}>
                    {progress ? (
                        <>
                            <div>Importing. Keep this page open.</div>
                            <ImportProgress progress={progress} onCancel={cancel} />
                        </>
                    ) : (
                        <>
                            <FileButton className="start-screen__choose" disabled={isBusy} onPick={start}>Choose your files</FileButton>
                            <div className="start-screen__hint">
                                <span className="start-screen__drop">You can also drop them here. </span>
                                A .zip from Google Takeout, Strava or Garmin, or .json, .gpx, .fit, .tcx and .kml files
                            </div>
                        </>
                    )}
                    <div role="status" className="start-screen__message">{message}</div>
                </div>

                <button type="button" className="filter-link start-screen__example" disabled={isBusy} onClick={showExample}>
                    {example === "loading" ? "Opening the example…" : "No files yet? Try it with an example"}
                </button>
                {example === "failed" && <p role="alert" className="start-screen__message">The example could not be opened. Check your connection and try again.</p>}

                <ExportGuides />

                <section>
                    <h2>Your files stay with you</h2>
                    <p>
                        They are read and saved only in this browser, and are not uploaded. The background map comes
                        from <a href="https://openfreemap.org" target="_blank" rel="noreferrer">OpenFreeMap</a>, which can see which
                        areas of the map you look at, but not your points. <a href="privacy.html">More about privacy</a>
                    </p>
                </section>
            </div>
        </main>
    );
}
