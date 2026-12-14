import { useCallback, useEffect, useRef, useState } from "react";
import { findPoint } from "./data";

const RADIUS_PIXELS = 10;

// What is under the cursor, as { point, x, y, width, height } or null. Only one point is looked for at a time, as
// the cursor can move faster than they are found. findAt does the same once, for a click.
export default function useHover({ drawingId, filter }) {
    const [hover, setHover] = useState(null);
    // The newest position to look at, and whether an earlier one is still being looked at.
    const next = useRef(null);
    const isLooking = useRef(false);

    const findAt = useCallback(async ({ x, y, viewport }) => {
        if (drawingId === undefined || !viewport || x < 0 || y < 0 || !(filter.points || filter.lines)) return null;

        const [lng, lat] = viewport.unproject([x, y]);
        return findPoint({ id: drawingId, lng, lat, zoom: viewport.zoom, radius: RADIUS_PIXELS, filter });
    }, [drawingId, filter]);

    const clearHover = useCallback(() => {
        next.current = null;
        setHover(null);
    }, []);

    const handleHover = useCallback(async (info) => {
        next.current = { info, findAt };
        if (isLooking.current) return;

        isLooking.current = true;
        let looked = null;
        while (next.current && next.current !== looked) {
            looked = next.current;
            const { x, y, viewport } = looked.info;
            const point = await looked.findAt(looked.info).catch((err) => console.warn(err));
            // The map may have moved, or changed, in the meantime.
            if (next.current) setHover(point ? { point, x, y, width: viewport.width, height: viewport.height } : null);
        }
        isLooking.current = false;
    }, [findAt]);

    useEffect(() => clearHover, [findAt, clearHover]);

    return { hover, handleHover, clearHover, findAt };
}
