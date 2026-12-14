import React, { Suspense, lazy, useCallback, useEffect, useState } from "react";
import "./App.css";
import StartScreen from "./StartScreen";
import { closeExample, getStart, openExample } from "./data";
import { clearStored, readStored } from "./usePersistentState";

// Loaded when it is needed, as the map libraries are large.
// The file can be gone after an update of the site, while the page is still open.
const MapComponent = lazy(() => import("./MapComponent").catch((err) => {
    console.error(err);
    return { default: () => <div role="alert" className="app-loading app-failed">The map could not be loaded. Reload the page to try again.</div> };
}));

const LOADING = { screen: "loading" };
// Settings about the data that is shown. Others, such as colours, are kept when it is gone.
const DATA_SETTINGS = ["lockedActivity", "dateRange", "hiddenActivities"];

const findStart = (signal) => {
    const { useLocationHistory } = readStored("settings", { useLocationHistory: false });
    return getStart({ preferredSource: useLocationHistory ? "location_history" : "activity", signal });
};

// Shows the start screen until there is data, and then the map.
export default function App() {
    const [view, setView] = useState(LOADING);

    const showData = useCallback(async (signal, mapProps = {}) => {
        try {
            const start = await findStart(signal);
            // Can be left from an example, or from data that the browser has deleted.
            if (!start) clearStored(DATA_SETTINGS);
            setView(start ? { screen: "map", mapProps: { start, ...mapProps } } : { screen: "start" });
        } catch (err) {
            if (signal.aborted) return;
            console.error(err);
            setView({
                screen: "start",
                problem: err.name === "VersionError"
                    ? "This page is out of date. Reload it to see your data."
                    : "Your saved data could not be opened. Reload the page to try again.",
            });
        }
    }, []);

    useEffect(() => {
        const controller = new AbortController();
        showData(controller.signal);
        return () => controller.abort();
    }, [showData]);

    const handleImported = (importResult) => showData(new AbortController().signal, { importResult });

    const showExample = async (signal) => {
        await openExample({ signal });
        await showData(signal, { isExample: true });
    };

    const leaveMap = async () => {
        clearStored(DATA_SETTINGS);
        // It is the same after deleting, as there is nothing left then.
        await closeExample().catch((err) => console.error(err));
        setView({ screen: "start" });
    };

    if (view.screen === "loading") return <div className="app-loading" />;
    if (view.screen === "map") {
        return (
            <Suspense fallback={<div className="app-loading" />}>
                <div className="App">
                    <header className="App-header">
                        <MapComponent {...view.mapProps} onLeave={leaveMap} />
                    </header>
                </div>
            </Suspense>
        );
    }
    return <StartScreen problem={view.problem} onImported={handleImported} onShowExample={showExample} />;
}
