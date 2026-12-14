import React, { useCallback, useEffect, useState } from "react";
import StartScreen from "./StartScreen";
import { closeExample, getStart, openExample } from "./data";
import { clearStored, readStored } from "./usePersistentState";

const LOADING = { screen: "loading" };
// Settings about the data that is shown. Others, such as colours, are kept when it is gone.
const DATA_SETTINGS = ["lockedActivity", "dateRange", "hiddenActivities"];

const findStart = (signal) => {
    const { useLocationHistory } = readStored("settings", { useLocationHistory: false });
    return getStart({ preferredSource: useLocationHistory ? "location_history" : "activity", signal });
};

// Shows the start screen until there is data, and then the map. renderMap gets the props of the map.
export default function LocalApp({ renderMap }) {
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
    if (view.screen === "map") return renderMap({ ...view.mapProps, onLeave: leaveMap });
    return <StartScreen problem={view.problem} onImported={handleImported} onShowExample={showExample} />;
}
