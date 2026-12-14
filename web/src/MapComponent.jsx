import React, { useCallback, useEffect, useRef, useState, useMemo } from "react";
import { DeckGL } from "@deck.gl/react";
import { ScatterplotLayer, LineLayer} from "@deck.gl/layers";
import {HeatmapLayer} from "@deck.gl/aggregation-layers";
import { Map as BackgroundMap } from "react-map-gl/maplibre";
import "maplibre-gl/dist/maplibre-gl.css";
import "./MapComponent.css";
import LayerControls from './LayerControls';
import { ActivityMenu, DateMenu } from "./FilterControls";
import ImportPanel from "./ImportPanel";
import HoverTooltip from "./HoverTooltip";
import LoadingDialog from "./LoadingDialog";
import LocateButton from "./LocateButton";
import LockedHighlight from "./LockedHighlight";
import PointLayer from "./PointLayer";
import SettingsMenu from "./SettingsMenu";
import StoredData from "./StoredData";
import { DEFAULT_MAP_STYLE, MAP_STYLES, toMapStyle } from "./mapStyles";
import useDeviceLocation from "./useDeviceLocation";
import useDrawing from "./useDrawing";
import useHover from "./useHover";
import usePersistentState from "./usePersistentState";
import { getActivity, getDateRange, getLines, getTypes, isLocal } from "./data";
import { defaultActivityColor, hexToRgb } from "./utils/functions/color";
import { dateRangeToTimes, toLocalDate } from "./utils/functions/dates";
import { fitBounds } from "./utils/functions/fitBounds";
import { colorPoints, weighPoints } from "./utils/functions/pointArrays";

const DEFAULT_LAYERS = {
    map: { visible: true, opacity: 100, style: DEFAULT_MAP_STYLE },
    points: { visible: true, opacity: 50, size: 1 },
    lines: { visible: false, opacity: 20, width: 1 },
    heatmap: { visible: false, opacity: 100, radius: 30, intensity: 1, threshold: 0.03 },
};
const DEFAULT_OPEN_MENUS = { dates: true };
const DEFAULT_SETTINGS = { useLocationHistory: false, highlightOnHover: false, lowPerformance: true };
// Most points loaded in low performance mode.
const LOW_PERFORMANCE_MAX_POINTS = 200000;
const HIGHLIGHT_COLOR = [255, 255, 255];
const LOCATION_COLOR = [59, 130, 246];
// Centring on the location zooms in to at least this, but never out.
const LOCATION_MIN_ZOOM = 14;
const DEFAULT_VIEW = { longitude: 25.5, latitude: 65, zoom: 10 };
const START_MAX_ZOOM = 16;
const DEFAULT_DATE_RANGE = { from: "", to: "" };
const NO_ENTRIES = {};
const NO_ACTIVITIES = [];

// The filtered out points are still in the data, as that is faster to change than which points there are.
const toPointData = ({ length, positions }, attributes) => ({
    length,
    attributes: { getPosition: positions, ...attributes },
});

// The credits are on top of the points, so those under them cannot be pointed at.
const isOnCredits = (event) => Boolean(event?.srcEvent?.target?.closest?.(".maplibregl-ctrl"));

// Leaves room for the buttons, and for the panel beside the map where the screen is large enough to show it.
function startView({ bounds }) {
    const { innerWidth: width, innerHeight: height } = window;
    const hasPanel = width > 640 && height > 500;
    return fitBounds(bounds, { width, height, padding: [hasPanel ? 270 : 40, 70], maxZoom: START_MAX_ZOOM });
}

// With local data, start is the source and the area to open at, and importResult is how the import that
// led here went. onLeave is called when all data was deleted, or to close the example.
export default function MapComponent({ start = null, importResult = null, isExample = false, onLeave }) {
    const [layers, setLayers] = usePersistentState("layers.v2", DEFAULT_LAYERS);
    const [dateRange, setDateRange] = usePersistentState("dateRange", DEFAULT_DATE_RANGE);
    const [hiddenActivities, setHiddenActivities] = usePersistentState("hiddenActivities", NO_ACTIVITIES);
    const [activityColors, setActivityColors] = usePersistentState("activityColors", NO_ENTRIES);
    const [openMenus, setOpenMenus] = usePersistentState("openMenus.v2", DEFAULT_OPEN_MENUS);
    const [settings, setSettings] = usePersistentState(
        "settings", DEFAULT_SETTINGS, start && { useLocationHistory: start.source === "location_history" }
    );
    const [lockedActivity, setLockedActivity] = usePersistentState("lockedActivity", null);
    const updateSettings = useCallback((changes) => {
        setSettings((prev) => ({ ...prev, ...changes }));
        // Activity ids only exist in the activity source.
        if ("useLocationHistory" in changes) setLockedActivity(null);
    }, [setSettings, setLockedActivity]);
    const dataSource = settings.useLocationHistory ? "location_history" : "activity";
    const maxPoints = settings.lowPerformance ? LOW_PERFORMANCE_MAX_POINTS : null;

    const [dateLimits, setDateLimits] = useState({ min: "", max: "" });
    const [activities, setActivities] = useState(null);

    const dateFilter = useMemo(() => dateRangeToTimes(dateRange), [dateRange]);

    // Only the changed fields are passed, since a delayed date commit can hold an old range.
    const updateDateRange = useCallback((changes) => {
        setDateRange((prev) => (
            Object.keys(changes).every((key) => prev[key] === changes[key]) ? prev : { ...prev, ...changes }
        ));
    }, [setDateRange]);
    const toggleMenu = useCallback((id) => {
        setOpenMenus((prev) => ({ ...prev, [id]: !prev[id] }));
    }, [setOpenMenus]);
    const updateActivityColor = useCallback((type, color) => {
        setActivityColors((prev) => ({ ...prev, [type]: color }));
    }, [setActivityColors]);
    const updateLayer = useCallback((id, changes) => {
        setLayers((prev) => ({ ...prev, [id]: { ...prev[id], ...changes } }));
    }, [setLayers]);

    // DeckGL overrides the style prop of its Map child, so opacity is set on the canvas.
    const [mapInstance, setMapInstance] = useState(null);
    const mapOpacity = layers.map.opacity;
    useEffect(() => {
        if (mapInstance) mapInstance.getCanvas().style.opacity = mapOpacity / 100;
    }, [mapInstance, mapOpacity]);
    const deckRef = useRef(null);
    // Changes when files have been imported, to load the points again.
    const [importCount, setImportCount] = useState(0);

    const [viewState, setViewState] = useState(() => ({
        ...(start ? startView(start) : DEFAULT_VIEW),
        pitch: 0,
        bearing: 0,
    }));

    useEffect(() => {
        const controller = new AbortController();
        const { signal } = controller;
        const ignoreCancelled = (handler) => (err) => {
            if (!signal.aborted) handler(err);
        };

        setDateLimits({ min: "", max: "" });
        setActivities(null);
        getDateRange({ source: dataSource, signal }).then((range) => {
            if (!range?.first_timestamp || !range?.last_timestamp) return;
            setDateLimits({ min: toLocalDate(range.first_timestamp), max: toLocalDate(range.last_timestamp) });
        }).catch(ignoreCancelled((err) => console.warn(err)));
        getTypes({ source: dataSource, signal }).then(setActivities).catch(ignoreCancelled((err) => {
            console.warn(err);
            setActivities([]);
        }));
        return () => controller.abort();
    }, [dataSource, importCount]);

    const getBounds = useCallback(() => deckRef.current?.deck?.getViewports()[0]?.getBounds(), []);
    const { drawing, progress } = useDrawing({ source: dataSource, maxPoints, version: importCount, viewState, getBounds });
    const drawingId = drawing?.id;
    const positions = useMemo(() => drawing && { value: drawing.positions, size: 3 }, [drawing]);

    const pointsVisible = layers.points.visible;
    const linesVisible = layers.lines.visible;
    const heatmapVisible = layers.heatmap.visible;
    const filter = useMemo(() => ({
        times: dateFilter, hiddenTypes: hiddenActivities, points: pointsVisible, lines: linesVisible,
    }), [dateFilter, hiddenActivities, pointsVisible, linesVisible]);

    const dotSize = Math.max(layers.points.size, (layers.points.size * 10000) / Math.pow(2, viewState.zoom));

    // A layer that is off is left out of the deck entirely, so it costs no drawing or aggregation.
    const [lineData, setLineData] = useState(null);
    useEffect(() => {
        if (!linesVisible || !drawing || drawing.length < 2) {
            setLineData(null);
            return undefined;
        }

        // The old lines stay until the new ones are ready.
        const controller = new AbortController();
        const { signal } = controller;
        const lineFilter = { times: dateFilter, hiddenTypes: hiddenActivities };
        getLines({ id: drawing.id, filter: lineFilter, signal }).then((lines) => {
            if (signal.aborted || !lines) return;
            setLineData({
                length: drawing.length - 1,
                attributes: {
                    // Each line goes from one point to the next, so both ends are in the same array.
                    getSourcePosition: { value: drawing.positions, size: 3 },
                    getTargetPosition: { value: drawing.positions.subarray(3), size: 3 },
                    getColor: { value: lines.colors, size: 4, normalized: true },
                    getWidth: { value: lines.widths, size: 1 },
                },
            });
        }).catch((err) => {
            if (!signal.aborted) console.error(err);
        });
        return () => controller.abort();
    }, [drawing, dateFilter, hiddenActivities, linesVisible]);

    const { opacity: lineOpacity, width: lineWidth } = layers.lines;
    const lineLayer = useMemo(() => lineData && new LineLayer({
        id: "line-layer",
        data: lineData,
        widthScale: lineWidth,
        opacity: lineOpacity / 100,
    }), [lineData, lineWidth, lineOpacity]);

    const pointOpacity = layers.points.opacity;
    const pointData = useMemo(() => {
        if (!pointsVisible || !drawing?.length) return null;

        const rgbOf = (type) => hexToRgb(activityColors[type] || defaultActivityColor(type));
        const colors = colorPoints(drawing, { times: dateFilter, hiddenTypes: hiddenActivities }, rgbOf);
        return toPointData({ length: drawing.length, positions }, { getFillColor: { value: colors, size: 4, normalized: true } });
    }, [drawing, positions, dateFilter, hiddenActivities, pointsVisible, activityColors]);
    const scatterLayer = useMemo(() => pointData && new PointLayer({
        id: "scatterplot-layer",
        data: pointData,
        getRadius: dotSize,
        opacity: pointOpacity / 100,
    }), [pointData, dotSize, pointOpacity]);

    const { opacity: heatmapOpacity, radius: radiusPixels, intensity, threshold } = layers.heatmap;
    const heatmapData = useMemo(() => {
        if (!heatmapVisible || !drawing?.length) return null;

        const weights = weighPoints(drawing, { times: dateFilter, hiddenTypes: hiddenActivities });
        return toPointData({ length: drawing.length, positions }, { getWeight: { value: weights, size: 1 } });
    }, [drawing, positions, dateFilter, hiddenActivities, heatmapVisible]);
    const heatLayer = useMemo(() => heatmapData && new HeatmapLayer({
        id: "heatmap-layer",
        data: heatmapData,
        radiusPixels,
        intensity,
        threshold,
        opacity: heatmapOpacity / 100,
    }), [heatmapData, radiusPixels, intensity, threshold, heatmapOpacity]);

    // Only what is drawn as points or lines can be hovered, so the heatmap has no tooltip.
    const { hover, handleHover, clearHover, findAt } = useHover({ drawingId, filter });

    const handleClick = useCallback(async (info, event) => {
        if (isOnCredits(event)) return;

        const point = await findAt(info).catch((err) => console.warn(err));
        if (!point?.activityId) return;

        setLockedActivity((prev) => (
            prev?.id === point.activityId ? null : { id: point.activityId, type: point.type, time: point.time }
        ));
    }, [findAt, setLockedActivity]);

    // The highlight is drawn on top as its own small layers, so the full layers are left
    // alone and moving between activities only costs drawing a few hundred extra points.
    const hoveredActivity = settings.highlightOnHover ? hover?.point.activityId || null : null;
    const highlightedId = lockedActivity?.id || hoveredActivity;
    const [highlighted, setHighlighted] = useState(null);
    useEffect(() => {
        if (!highlightedId || drawingId === undefined) {
            setHighlighted(null);
            return undefined;
        }

        const controller = new AbortController();
        const { signal } = controller;
        getActivity({ id: drawingId, activityId: highlightedId, filter, signal }).then((activity) => {
            if (!signal.aborted && activity) setHighlighted(activity);
        }).catch((err) => {
            if (!signal.aborted) console.error(err);
        });
        return () => controller.abort();
    }, [highlightedId, drawingId, filter]);

    const highlightLayers = useMemo(() => {
        if (!highlighted) return [];

        const { points, sources, targets } = highlighted;
        // Points get the same pixel width as the lines, so a highlighted path looks even.
        const highlightWidth = lineWidth + 2;

        return [
            sources.length > 0 && new LineLayer({
                id: "highlight-line-layer",
                data: {
                    length: sources.length / 3,
                    attributes: { getSourcePosition: { value: sources, size: 3 }, getTargetPosition: { value: targets, size: 3 } },
                },
                getColor: HIGHLIGHT_COLOR,
                getWidth: highlightWidth,
            }),
            points.length > 0 && new ScatterplotLayer({
                id: "highlight-point-layer",
                data: { length: points.length / 3, attributes: { getPosition: { value: points, size: 3 } } },
                getRadius: highlightWidth / 2,
                radiusUnits: "pixels",
                getFillColor: HIGHLIGHT_COLOR,
            }),
        ];
    }, [highlighted, lineWidth]);

    const deviceLocation = useDeviceLocation();
    const locationLayers = useMemo(() => {
        if (!deviceLocation) return [];

        const shared = {
            data: [deviceLocation],
            getPosition: (d) => [d.longitude, d.latitude],
        };

        return [
            new ScatterplotLayer({
                ...shared,
                id: "location-accuracy-layer",
                getRadius: (d) => d.accuracy,
                getFillColor: [...LOCATION_COLOR, 40],
            }),
            new ScatterplotLayer({
                ...shared,
                id: "location-layer",
                getRadius: 7,
                radiusUnits: "pixels",
                getFillColor: LOCATION_COLOR,
                stroked: true,
                getLineColor: [255, 255, 255],
                getLineWidth: 2,
                lineWidthUnits: "pixels",
            }),
        ];
    }, [deviceLocation]);

    const moveView = (nextViewState) => {
        clearHover();
        setViewState(nextViewState);
    };
    const centreOnLocation = () => moveView((prev) => ({
        ...prev,
        longitude: deviceLocation.longitude,
        latitude: deviceLocation.latitude,
        zoom: Math.max(prev.zoom, LOCATION_MIN_ZOOM),
    }));

    return (
        <div className="map-view">
            <DeckGL
                ref={deckRef}
                viewState={viewState}
                controller={true}
                layers={[lineLayer, scatterLayer, heatLayer, ...highlightLayers, ...locationLayers]}
                onViewStateChange={({ viewState }) => moveView(viewState)}
                onHover={(info, event) => (isOnCredits(event) ? clearHover() : handleHover(info))}
                onClick={handleClick}
                getCursor={({ isDragging }) => {
                    if (isDragging) return "grabbing";
                    return hover ? "pointer" : "grab";
                }}
                style={{ width: '100%', height: '100%' }}
            >
                {layers.map.visible && (
                    <BackgroundMap
                        mapStyle={MAP_STYLES[toMapStyle(layers.map.style)].url}
                        ref={setMapInstance}
                    />
                )}
            </DeckGL>
            {progress.status !== "done" && (
                <LoadingDialog
                    loaded={progress.loaded}
                    total={progress.total}
                    failed={progress.status === "failed"}
                />
            )}
            {hover && <HoverTooltip {...hover} colors={activityColors} />}
            <div className="map-status">
                {lockedActivity && <LockedHighlight activity={lockedActivity} onTurnOff={() => setLockedActivity(null)} />}
                {isExample && (
                    <div className="import-panel">
                        <span>These are invented activities.</span>
                        <button type="button" className="filter-link" onClick={onLeave}>Use your own files</button>
                    </div>
                )}
                {isLocal && !isExample && (
                    <ImportPanel
                        source={dataSource}
                        initialResult={importResult}
                        onImported={() => setImportCount((prev) => prev + 1)}
                        onShowSource={(source) => updateSettings({ useLocationHistory: source === "location_history" })}
                    />
                )}
            </div>
            {deviceLocation && <LocateButton onClick={centreOnLocation} />}
            <SettingsMenu settings={settings} onChange={updateSettings}>
                {isLocal && !isExample && <StoredData key={importCount} onDeleted={onLeave} />}
            </SettingsMenu>
            <LayerControls
                layers={layers}
                onChange={updateLayer}
                openMenus={openMenus}
                onToggleMenu={toggleMenu}
                before={
                    <DateMenu
                        dateRange={dateRange}
                        limits={dateLimits}
                        onChange={updateDateRange}
                        open={Boolean(openMenus.dates)}
                        onToggle={toggleMenu}
                    />
                }
                after={
                    <ActivityMenu
                        activities={activities}
                        hidden={hiddenActivities}
                        colors={activityColors}
                        onHiddenChange={setHiddenActivities}
                        onColorChange={updateActivityColor}
                        open={Boolean(openMenus.activities)}
                        onToggle={toggleMenu}
                    />
                }
            />
        </div>
    );
}

