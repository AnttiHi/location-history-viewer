import React, { useEffect, useState } from "react";
import { deleteStoredData, getStoredData } from "./data";
import { plural } from "./utils/functions/plural";
import "./StoredData.css";

const LISTED_FILES = 5;

const formatSize = (bytes) => {
    const megabytes = bytes / 1e6;
    return megabytes < 1 ? "Less than 1 MB" : `About ${Math.round(megabytes).toLocaleString()} MB`;
};

function Summary({ points, activities, bytes, files, isProtected }) {
    return (
        <>
            <div>{plural(points, "point", "points")}{activities > 0 && `, ${plural(activities, "activity", "activities")}`}</div>
            <div className="settings__hint">{formatSize(bytes)}, saved only in this browser</div>
            <ul className="stored-data__files" aria-label="Imported files">
                {files.slice(0, LISTED_FILES).map(({ name, size, importedAt }) => (
                    <li key={`${importedAt}-${size}-${name}`}>
                        <span className="stored-data__name" title={name}>{name}</span>
                        <span className="stored-data__date">{new Date(importedAt).toLocaleDateString()}</span>
                    </li>
                ))}
                {files.length > LISTED_FILES && <li>and {plural(files.length - LISTED_FILES, "other file", "other files")}</li>}
            </ul>
            <div className="settings__hint">
                {isProtected
                    ? "Keep your export files, as clearing the browser's data removes this."
                    : "Keep your export files, as the browser may remove this if space runs low."}
            </div>
        </>
    );
}

// Shows what has been imported, and deletes it. onDeleted is called afterwards.
export default function StoredData({ onDeleted }) {
    const [stored, setStored] = useState(null);
    const [error, setError] = useState("");
    const [step, setStep] = useState("idle"); // idle, confirming or deleting

    useEffect(() => {
        const controller = new AbortController();
        getStoredData({ signal: controller.signal }).then(setStored, (err) => {
            if (controller.signal.aborted) return;
            console.error(err);
            setError("Could not read the saved data.");
        });
        return () => controller.abort();
    }, []);

    const deleteAll = async () => {
        setStep("deleting");
        setError("");
        try {
            await deleteStoredData();
            onDeleted();
        } catch (err) {
            console.error(err);
            setError("Could not delete the data.");
            setStep("idle");
        }
    };

    const isEmpty = stored?.files.length === 0;

    return (
        <div className="stored-data" role="group" aria-label="Your data">
            <div className="settings__title">Your data</div>
            {isEmpty && <div className="settings__hint">Nothing imported yet</div>}
            {stored && !isEmpty && <Summary {...stored} />}
            {error && <div role="alert">{error}</div>}
            {stored && !isEmpty && step === "idle" && (
                <button type="button" className="filter-link" onClick={() => setStep("confirming")}>Delete everything</button>
            )}
            {step === "confirming" && (
                <>
                    <div>Delete all imported data from this browser? This cannot be undone.</div>
                    <div className="filter-links">
                        <button type="button" className="filter-link stored-data__delete" onClick={deleteAll}>Delete</button>
                        <button type="button" className="filter-link" onClick={() => setStep("idle")}>Keep</button>
                    </div>
                </>
            )}
            {step === "deleting" && <div role="status">Deleting…</div>}
        </div>
    );
}
