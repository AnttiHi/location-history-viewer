import React, { useCallback, useEffect, useRef, useState, useMemo } from "react";
import { DeckGL } from "@deck.gl/react";
import { ScatterplotLayer, LineLayer} from "@deck.gl/layers";
import {HeatmapLayer} from "@deck.gl/aggregation-layers";
import { Map as BackgroundMap } from "react-map-gl/maplibre";
import "maplibre-gl/dist/maplibre-gl.css";
import "./MapComponent.css";
import AreaDetail from "./AreaDetail";
import LayerControls from './LayerControls';
import { ActivityMenu, DateMenu } from "./FilterControls";
import ImportPanel from "./ImportPanel";
import HoverTooltip from "./HoverTooltip";
import LoadingDialog from "./LoadingDialog";
import LocateButton from "./LocateButton";
import LockedHighlight from "./LockedHighlight";
import SettingsMenu from "./SettingsMenu";
import StoredData from "./StoredData";
import { DEFAULT_MAP_STYLE, MAP_STYLES, toMapStyle } from "./mapStyles";
import useDeviceLocation from "./useDeviceLocation";
import usePersistentState from "./usePersistentState";
import { getCount, getDateRange, getPoints, getTypes, isLocal } from "./data";
import { mergeAreaDetail } from "./utils/functions/areaDetail";
import { defaultActivityColor, hexToRgb } from "./utils/functions/color";
import { dateRangeToTimes, toLocalDate } from "./utils/functions/dates";
import { createHoverIndex } from "./utils/functions/hoverIndex";
import { getBearing } from "./utils/functions/getBearing";
import { fitBounds } from "./utils/functions/fitBounds";
import { hslToRgb } from "./utils/functions/hslToRgb";

const DEFAULT_LAYERS = {
    map: { visible: true, opacity: 100, style: DEFAULT_MAP_STYLE },
    points: { visible: true, opacity: 50, size: 1 },
    lines: { visible: false, opacity: 20, width: 1 },
    heatmap: { visible: false, opacity: 100, radius: 30, intensity: 1, threshold: 0.03 },
};
const DEFAULT_OPEN_MENUS = { dates: true };
const DEFAULT_SETTINGS = { useLocationHistory: false, highlightOnHover: false, lowPerformance: true };
const INITIAL_LOAD_PROGRESS = { loaded: 0, total: null, status: "loading" };
// Most points loaded in low performance mode.
const LOW_PERFORMANCE_MAX_POINTS = 200000;
// Most points loaded on top of those when asking for full detail of an area.
const AREA_MAX_POINTS = 200000;
const AREA_IDLE = { status: "idle", count: null };
const HOVER_RADIUS_PIXELS = 10;
const HIGHLIGHT_COLOR = [255, 255, 255];
const LOCATION_COLOR = [59, 130, 246];
// Centring on the location zooms in to at least this, but never out.
const LOCATION_MIN_ZOOM = 14;
const DEFAULT_VIEW = { longitude: 25.5, latitude: 65, zoom: 10 };
const START_MAX_ZOOM = 16;
const MAX_DISTANCE = 0.0005;
const DEFAULT_DATE_RANGE = { from: "", to: "" };
const NO_ENTRIES = {};
const NO_ACTIVITIES = [];

const activityOf = (point) => point.type || "Other";

function createPointParser() {
    // Points of an activity share one id string, instead of millions of parsed copies.
    const sharedIds = new Map();
    const shareId = (id) => {
        if (!sharedIds.has(id)) sharedIds.set(id, id);
        return sharedIds.get(id);
    };

    return (d) => ({
        ...d,
        activity_id: shareId(d.activity_id),
        time: new Date(d.timestamp).getTime(),
        message: new Date(d.timestamp).toLocaleString()
    });
}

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
    const hiddenSet = useMemo(() => new Set(hiddenActivities), [hiddenActivities]);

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
    const [data, setData] = useState({ geoData: [], roadsData: [], step: 1 });
    // The area loaded in full detail, as { bounds, points }, and how loading one is going.
    const [area, setArea] = useState(null);
    const [areaLoad, setAreaLoad] = useState(AREA_IDLE);
    const areaController = useRef(null);
    const deckRef = useRef(null);
    const [loadProgress, setLoadProgress] = useState(INITIAL_LOAD_PROGRESS);
    // Changes when files have been imported, to load the points again.
    const [importCount, setImportCount] = useState(0);

    const [viewState, setViewState] = useState(() => ({
        ...(start ? startView(start) : DEFAULT_VIEW),
        pitch: 0,
        bearing: 0,
    }));

    useEffect(() => {
        // Switching source or performance mode cancels a load still running for the old one.
        const controller = new AbortController();
        const { signal } = controller;

        let allGeoData = [];
        let currentPage = 1;
        const parsePoint = createPointParser();
        const pageSize = 500000;

        setData((prev) => ({ ...prev, geoData: [], step: 1 }));
        setArea(null);
        setAreaLoad(AREA_IDLE);
        setLoadProgress(INITIAL_LOAD_PROGRESS);
        setDateLimits({ min: "", max: "" });
        setActivities(null);

        const fetchTimestamps = async () => {
            const timestampData = await getDateRange({ source: dataSource, signal });

            if (!timestampData?.first_timestamp || !timestampData?.last_timestamp) return;

            setDateLimits({
                min: toLocalDate(timestampData.first_timestamp),
                max: toLocalDate(timestampData.last_timestamp),
            });
        };

        const fetchActivities = async () => {
            setActivities(await getTypes({ source: dataSource, signal }));
        };

        const fetchTotal = async () => {
            const { count, step } = await getCount({ source: dataSource, maxPoints, signal });

            setData((prev) => ({ ...prev, step }));
            setLoadProgress((prev) => ({ ...prev, total: count }));
        };

        const fetchPage = async (page) => {
            const pageData = await getPoints({ source: dataSource, maxPoints, page, limit: pageSize, signal });

            const enrichedData = pageData.map(parsePoint);

            allGeoData = [...allGeoData, ...enrichedData];

            setData((prev) => ({ ...prev, geoData: [...allGeoData] }));
            const finished = pageData.length < pageSize;
            setLoadProgress((prev) => ({
                ...prev,
                loaded: allGeoData.length,
                status: finished ? "done" : "loading",
            }));
            if (!finished) await fetchPage(page + 1);
        };
        const ignoreCancelled = (handler) => (err) => {
            if (!signal.aborted) handler(err);
        };

        fetchTimestamps().catch(ignoreCancelled((err) => console.warn(err)));
        fetchActivities().catch(ignoreCancelled((err) => {
            console.warn(err);
            setActivities([]);
        }));
        // The total only completes the dialog, so the points still load without it.
        fetchTotal().catch(ignoreCancelled((err) => console.warn(err)));
        fetchPage(currentPage).catch(ignoreCancelled((err) => {
            console.error(err);
            setLoadProgress((prev) => ({ ...prev, status: "failed" }));
        }));

        return () => {
            controller.abort();
            areaController.current?.abort();
        };
    }, [dataSource, maxPoints, importCount]);

    const loadVisibleArea = useCallback(async () => {
        const bounds = deckRef.current?.deck?.getViewports()[0]?.getBounds();
        if (!bounds) return;

        areaController.current?.abort();
        const controller = new AbortController();
        areaController.current = controller;

        const selection = { source: dataSource, bounds, signal: controller.signal };
        setAreaLoad({ status: "loading", count: null });

        try {
            const { count } = await getCount(selection);
            if (count > AREA_MAX_POINTS) {
                setAreaLoad({ status: "tooMany", count });
                return;
            }

            const areaData = await getPoints({ ...selection, page: 1, limit: AREA_MAX_POINTS });
            const parsePoint = createPointParser();
            // Only one area is kept, so loading more of them does not add up.
            setArea({ bounds, points: areaData.map((d) => ({ ...parsePoint(d), detailed: true })) });
            setAreaLoad(AREA_IDLE);
        } catch (err) {
            if (controller.signal.aborted) return;
            console.error(err);
            setAreaLoad({ status: "failed", count: null });
        }
    }, [dataSource]);

    const clearArea = useCallback(() => {
        setArea(null);
        setAreaLoad(AREA_IDLE);
    }, []);

    const points = useMemo(() => mergeAreaDetail(data.geoData, area), [data.geoData, area]);

    const dotSize = Math.max(layers.points.size, (layers.points.size * 10000) / Math.pow(2, viewState.zoom));
    const MAX_TIME = 1000000;
    const remapValue = (value, minInput, maxInput, minOutput, maxOutput) => {
        const clampedValue = Math.max(minInput, Math.min(maxInput, value));

        const logMin = Math.log(minInput);
        const logMax = Math.log(maxInput);
        const logValue = Math.log(clampedValue);

        return maxOutput - ((logValue - logMin) / (logMax - logMin)) * (maxOutput - minOutput);
    };

    // A layer that is off is left out of the deck entirely, so it costs no drawing or aggregation.
    const linesVisible = layers.lines.visible;
    // With only every step-th point loaded, neighbouring points are that much further apart.
    const maxSegmentLength = MAX_DISTANCE * data.step;
    const lines = useMemo(() => {
        if (!linesVisible || points.length < 2) return [];

        const lineSegments = [];

        for (let i = 0; i < points.length - 1; i++) {
            const current = points[i];
            const next = points[i + 1];
            if (hiddenSet.has(activityOf(current)) || hiddenSet.has(activityOf(next))) continue;
            const thinned = maxSegmentLength > MAX_DISTANCE && !(current.detailed && next.detailed);
            // The longer reach would otherwise join separate activities.
            if (thinned && current.activity_id !== next.activity_id) continue;

            const p1 = current.geojson.coordinates;
            const p2 = next.geojson.coordinates;

            const dist = Math.sqrt(Math.pow(p2[0] - p1[0], 2) + Math.pow(p2[1] - p1[1], 2));
            const timeDifference = next.time - current.time;

            if (
                timeDifference > 0 &&
                timeDifference < MAX_TIME &&
                dist < (thinned ? maxSegmentLength : MAX_DISTANCE) &&
                current.time >= dateFilter[0] &&
                current.time <= dateFilter[1]
            ) {
                lineSegments.push({
                    sourcePosition: [p1[1], p1[0]],
                    targetPosition: [p2[1], p2[0]],
                    bearing: getBearing([p1[1], p1[0]], [p2[1], p2[0]]),
                    dist,
                    timeDifference,
                    source: current,
                    target: next,
                });
            }
        }

        return lineSegments;
    }, [points, dateFilter, hiddenSet, linesVisible, maxSegmentLength]);

    const { opacity: lineOpacity, width: lineWidth } = layers.lines;
    const lineLayer = useMemo(() => {
        if (!linesVisible) return null;

        return new LineLayer({
            id: "line-layer",
            data: lines,
            getSourcePosition: (d) => d.sourcePosition,
            getTargetPosition: (d) => d.targetPosition,
            getColor: (d) => {
                const degrees = d.bearing;
                const hue = degrees % 360;
                return hslToRgb(hue, 40, 50);
            },
            opacity: lineOpacity / 100,
            getWidth: (d) => remapValue(d.dist, 0.001, 0.1, 10, lineWidth),
            updateTriggers: {
                getWidth: lineWidth,
            },
        });
    }, [lines, lineWidth, lineOpacity, linesVisible]);

    const pointsVisible = layers.points.visible;
    const heatmapVisible = layers.heatmap.visible;
    const pointsNeeded = pointsVisible || heatmapVisible;
    const filteredPoints = useMemo(() => {
        if (!pointsNeeded) return [];

        return points.filter(d =>
            d.time >= dateFilter[0] && d.time <= dateFilter[1] && !hiddenSet.has(activityOf(d))
        );
    }, [points, dateFilter, hiddenSet, pointsNeeded]);

    const pointOpacity = layers.points.opacity;
    const scatterLayer = useMemo(() => {
        if (!pointsVisible) return null;

        const rgbByType = {};
        const rgbOf = (type) => {
            if (!rgbByType[type]) rgbByType[type] = hexToRgb(activityColors[type] || defaultActivityColor(type));
            return rgbByType[type];
        };

        return new ScatterplotLayer({
            id: "scatterplot-layer",
            data: filteredPoints,
            getPosition: (d) => [d.geojson.coordinates[1], d.geojson.coordinates[0]],
            getRadius: dotSize,
            getFillColor: (d) => rgbOf(activityOf(d)),
            opacity: pointOpacity / 100,
            updateTriggers: {
                getFillColor: activityColors,
            },
        });
    }, [filteredPoints, dotSize, pointOpacity, pointsVisible, activityColors]);

    const { opacity: heatmapOpacity, radius: radiusPixels, intensity, threshold } = layers.heatmap;
    const thinnedWeight = data.step;
    const heatLayer = useMemo(() => {
        if (!heatmapVisible) return null;

        return new HeatmapLayer({
            id: "heatmap-layer",
            data: filteredPoints,
            getPosition: (d) => [d.geojson.coordinates[1], d.geojson.coordinates[0]],
            // A thinned point stands for all those left out, so a detailed area does not look busier.
            getWeight: (d) => (d.detailed ? 1 : thinnedWeight),
            updateTriggers: { getWeight: thinnedWeight },
            radiusPixels,
            intensity,
            threshold,
            opacity: heatmapOpacity / 100,
        })
    }, [filteredPoints, radiusPixels, intensity, threshold, heatmapOpacity, heatmapVisible, thinnedWeight]);

    // Only what is drawn as points or lines can be hovered, so the heatmap has no tooltip.
    const hoverPoints = pointsVisible ? filteredPoints : NO_ACTIVITIES;
    const [hover, setHover] = useState(null);
    const hoverIndex = useRef({ points: null, segments: null, index: null });

    useEffect(() => setHover(null), [hoverPoints, lines]);

    // Built on first use after the data changes, as loading changes it repeatedly.
    const getHoverIndex = useCallback(() => {
        if (hoverIndex.current.points !== hoverPoints || hoverIndex.current.segments !== lines) {
            hoverIndex.current = {
                points: hoverPoints,
                segments: lines,
                index: createHoverIndex(hoverPoints, lines, maxSegmentLength),
            };
        }
        return hoverIndex.current.index;
    }, [hoverPoints, lines, maxSegmentLength]);

    const pointUnderCursor = useCallback(({ x, y, viewport }) => {
        if (!viewport || x < 0 || y < 0) return null;

        const [lng, lat] = viewport.unproject([x, y]);
        return getHoverIndex().find(lng, lat, viewport.zoom, HOVER_RADIUS_PIXELS);
    }, [getHoverIndex]);

    const handleHover = useCallback((info) => {
        const point = pointUnderCursor(info);
        setHover(point ? { point, x: info.x, y: info.y, width: info.viewport.width, height: info.viewport.height } : null);
    }, [pointUnderCursor]);

    const handleClick = useCallback((info) => {
        const point = pointUnderCursor(info);
        if (!point?.activity_id) return;

        setLockedActivity((prev) => (
            prev?.id === point.activity_id
                ? null
                : { id: point.activity_id, type: activityOf(point), time: point.time }
        ));
    }, [pointUnderCursor, setLockedActivity]);

    // The highlight is drawn on top as its own small layers, so the full layers are left
    // alone and moving between activities only costs drawing a few hundred extra points.
    const hoveredActivity = settings.highlightOnHover ? hover?.point.activity_id || null : null;
    const highlightedId = lockedActivity?.id || hoveredActivity;
    const stillLoading = loadProgress.status === "loading";
    const highlighted = useMemo(() => {
        // A lock restored from an earlier visit waits for loading, to not rebuild the index per page.
        if (!highlightedId || (stillLoading && !hoveredActivity)) return null;
        return getHoverIndex().activity(highlightedId);
    }, [highlightedId, hoveredActivity, stillLoading, getHoverIndex]);

    const highlightLayers = useMemo(() => {
        if (!highlighted) return [];

        // Points get the same pixel width as the lines, so a highlighted path looks even.
        const highlightWidth = lineWidth + 2;

        return [
            new LineLayer({
                id: "highlight-line-layer",
                data: highlighted.segments,
                getSourcePosition: (d) => d.sourcePosition,
                getTargetPosition: (d) => d.targetPosition,
                getColor: HIGHLIGHT_COLOR,
                getWidth: highlightWidth,
                updateTriggers: { getWidth: highlightWidth },
            }),
            new ScatterplotLayer({
                id: "highlight-point-layer",
                data: highlighted.points,
                getPosition: (d) => [d.geojson.coordinates[1], d.geojson.coordinates[0]],
                getRadius: highlightWidth / 2,
                radiusUnits: "pixels",
                getFillColor: HIGHLIGHT_COLOR,
                updateTriggers: { getRadius: highlightWidth },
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
        setHover(null);
        setViewState(nextViewState);
        // The count was for the area before moving.
        setAreaLoad((prev) => (prev.status === "tooMany" ? AREA_IDLE : prev));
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
                onHover={handleHover}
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
            {loadProgress.status !== "done" && (
                <LoadingDialog
                    loaded={loadProgress.loaded}
                    total={loadProgress.total}
                    failed={loadProgress.status === "failed"}
                />
            )}
            {hover && <HoverTooltip {...hover} colors={activityColors} />}
            <div className="map-status">
                {data.step > 1 && loadProgress.status === "done" && (
                    <AreaDetail
                        status={areaLoad.status}
                        count={areaLoad.count}
                        maxPoints={AREA_MAX_POINTS}
                        loadedCount={area ? area.points.length : null}
                        onLoad={loadVisibleArea}
                        onClear={clearArea}
                    />
                )}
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

