import { useEffect, useState } from "react";
import { findArea, forgetOlder, getDrawing } from "./data";
import { containsBounds, padBounds } from "./utils/functions/bounds";

// Most points loaded on top of the thinned ones, to show the visible area in full detail.
const AREA_MAX_POINTS = 200000;
// More than what is visible is loaded where possible, to not load again after each small move.
const AREA_PADDING = 0.5;
// How long the map has to stay still first, in milliseconds.
const AREA_DELAY = 250;
const LOADING = { status: "loading", loaded: 0, total: null };

// Loads what the map draws. Points that were left out to have at most maxPoints are added for the visible area
// once it has few enough. Getting new values for version loads everything again.
// getBounds gives the visible area, and viewState is only used to tell when that changes.
export default function useDrawing({ source, maxPoints, version, viewState, getBounds }) {
    const [progress, setProgress] = useState(LOADING);
    const [shown, setShown] = useState({ drawing: null, area: null });
    const { drawing, area } = shown;

    useEffect(() => {
        // Switching source or performance mode cancels a load still running for the old one.
        const controller = new AbortController();
        const { signal } = controller;
        setShown({ drawing: null, area: null });
        setProgress(LOADING);
        getDrawing({ source, maxPoints, signal, onProgress: (counts) => setProgress({ status: "loading", ...counts }) })
            .then((loaded) => {
                if (signal.aborted) return;
                setShown({ drawing: loaded, area: null });
                setProgress((prev) => ({ ...prev, status: "done" }));
            })
            .catch((err) => {
                if (signal.aborted) return;
                console.error(err);
                setProgress((prev) => ({ ...prev, status: "failed" }));
            });
        return () => controller.abort();
    }, [source, maxPoints, version]);

    const drawingId = drawing?.id;
    useEffect(() => {
        if (drawingId !== undefined) forgetOlder({ id: drawingId }).catch((err) => console.warn(err));
    }, [drawingId]);

    const isThinned = drawing !== null && drawing.step > 1;
    useEffect(() => {
        if (!isThinned) return undefined;

        const controller = new AbortController();
        const { signal } = controller;
        const loadArea = async () => {
            const bounds = getBounds();
            if (!bounds || (area && containsBounds(area, bounds))) return;

            const areas = [padBounds(bounds, AREA_PADDING), bounds];
            const found = await findArea({ source, areas, maxPoints: AREA_MAX_POINTS, signal });
            // Without this, an area left behind would stand out from the thinned points around it.
            if (!found && !area) return;
            const detailed = await getDrawing({ source, maxPoints, area: found, signal });
            if (!signal.aborted) setShown({ drawing: detailed, area: found });
        };
        const timer = setTimeout(() => loadArea().catch((err) => {
            // The thinned points are still there, and moving the map tries again.
            if (!signal.aborted) console.warn(err);
        }), AREA_DELAY);
        return () => {
            clearTimeout(timer);
            controller.abort();
        };
    }, [isThinned, area, source, maxPoints, viewState, getBounds]);

    return { drawing, progress };
}
