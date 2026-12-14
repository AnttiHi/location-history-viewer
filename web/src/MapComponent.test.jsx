import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import MapComponent from './MapComponent';
import { deleteStoredData, findArea, findPoint, getActivity, getDateRange, getDrawing, getLines, getStoredData, getTypes, importFiles } from './data';

const mockBounds = [24, 60, 25, 61];
let mockDeck;

const mockLocal = vi.hoisted(() => ({ value: false }));
vi.mock('./data', () => ({
    findArea: vi.fn(), findPoint: vi.fn(), forgetOlder: vi.fn(async () => {}), getActivity: vi.fn(), getDateRange: vi.fn(),
    getDrawing: vi.fn(), getLines: vi.fn(), getTypes: vi.fn(), importFiles: vi.fn(), deleteStoredData: vi.fn(), getStoredData: vi.fn(),
    get isLocal() { return mockLocal.value; },
}));
// Drawing needs WebGL, so these only keep what they are given.
vi.mock('@deck.gl/react', async () => {
    const React = await import('react');
    return {
        DeckGL: ({ ref, ...props }) => {
            mockDeck = props;
            React.useImperativeHandle(ref, () => ({ deck: { getViewports: () => [{ getBounds: () => mockBounds }] } }));
            return null;
        },
    };
});
vi.mock('@deck.gl/layers', () => {
    class Layer { constructor(props) { Object.assign(this, props); } }
    return { ScatterplotLayer: Layer, LineLayer: Layer };
});
vi.mock('@deck.gl/aggregation-layers', () => ({ HeatmapLayer: class {} }));
vi.mock('react-map-gl/maplibre', () => ({ Map: () => null }));

let lastId = 0;
// Points with the given longitudes, one second apart.
const drawingOf = (lngs, { step = 1 } = {}) => ({
    id: ++lastId,
    length: lngs.length,
    step,
    positions: Float64Array.from(lngs.flatMap((lng) => [lng, 60, 0])),
    times: Float64Array.from(lngs, (_, i) => i * 1000),
    types: Uint16Array.from(lngs, (_, i) => i % 2),
    typeNames: ['Walking', 'Running'],
    detailed: step > 1 ? new Uint8Array(lngs.length) : null,
});
const layer = (id) => mockDeck.layers.find((l) => l?.id === id);
const drawn = () => {
    const { value } = layer('scatterplot-layer')?.data.attributes.getPosition ?? { value: [] };
    return [...value].filter((_, i) => i % 3 === 0);
};
const opacities = () => [...layer('scatterplot-layer').data.attributes.getFillColor.value].filter((_, i) => i % 4 === 3);
const cursor = { x: 5, y: 6, viewport: { unproject: () => [24.5, 60.5], zoom: 12, width: 800, height: 600 } };
const store = (key, value) => localStorage.setItem(`fit-history-viewer.${key}`, JSON.stringify(value));

// A promise settled by the test, to look at what happens in between.
function pending() {
    const result = {};
    result.promise = new Promise((resolve, reject) => Object.assign(result, { resolve, reject }));
    return result;
}

function serve(drawing = drawingOf([1, 3])) {
    getDateRange.mockResolvedValue({ first_timestamp: null, last_timestamp: null });
    getTypes.mockResolvedValue([{ type: 'Walking', count: 4 }]);
    getDrawing.mockResolvedValue(drawing);
    findArea.mockResolvedValue(null);
}

beforeEach(() => {
    vi.clearAllMocks();
    mockLocal.value = false;
    localStorage.clear();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => vi.restoreAllMocks());

describe('loading', () => {
    test('shows progress until the points are drawn', async () => {
        serve();
        const loading = pending();
        getDrawing.mockReturnValue(loading.promise);
        render(<MapComponent />);
        const { onProgress, ...request } = getDrawing.mock.calls[0][0];
        act(() => onProgress({ loaded: 0, total: 2 }));

        expect(screen.getByText('0 / 2')).toBeInTheDocument();
        expect(request).toMatchObject({ source: 'activity', maxPoints: 200000 });
        await act(async () => loading.resolve(drawingOf([1, 3])));
        expect(screen.queryByText('Loading points')).not.toBeInTheDocument();
        expect(drawn()).toEqual([1, 3]);
    });

    test('says so when the points cannot be loaded', async () => {
        serve();
        getDrawing.mockRejectedValue(new Error('no connection'));
        render(<MapComponent />);

        expect(await screen.findByText('Could not load all points')).toBeInTheDocument();
    });

    test('draws the points even if the other requests fail', async () => {
        serve();
        [getDateRange, getTypes].forEach((request) => request.mockRejectedValue(new Error('no connection')));
        render(<MapComponent />);

        await waitFor(() => expect(drawn()).toEqual([1, 3]));
        expect(screen.queryByText('Could not load all points')).not.toBeInTheDocument();
    });

    test('draws nothing when there are no points', async () => {
        store('layers.v2', { lines: { visible: true }, heatmap: { visible: true } });
        serve(drawingOf([]));
        render(<MapComponent />);
        await waitFor(() => expect(screen.queryByText('Loading points')).not.toBeInTheDocument());

        expect(mockDeck.layers.filter(Boolean)).toEqual([]);
        expect(getLines).not.toHaveBeenCalled();
    });

    test('switching source cancels the old load without reporting it as failed', async () => {
        serve();
        const old = pending();
        getDrawing.mockImplementation(({ source }) => (source === 'activity' ? old.promise : Promise.resolve(drawingOf([7]))));
        render(<MapComponent />);
        const { signal } = getDrawing.mock.calls[0][0];
        userEvent.click(screen.getByRole('button', { name: 'Settings' }));
        userEvent.click(screen.getByLabelText('Use location history'));
        expect(signal.aborted).toBe(true);
        await act(async () => old.reject(new Error('aborted')));

        await waitFor(() => expect(drawn()).toEqual([7]));
        expect(screen.queryByText('Could not load all points')).not.toBeInTheDocument();
    });

    test('turning off low performance mode loads again without a limit', async () => {
        serve();
        render(<MapComponent />);
        userEvent.click(screen.getByRole('button', { name: 'Settings' }));
        userEvent.click(screen.getByLabelText('Low performance mode'));

        expect(getDrawing.mock.calls[0][0].signal.aborted).toBe(true);
        await waitFor(() => expect(getDrawing).toHaveBeenLastCalledWith(expect.objectContaining({ maxPoints: null })));
        await waitFor(() => expect(drawn()).toEqual([1, 3]));
    });
});

describe('full detail of the visible area', () => {
    const move = (longitude) => act(async () => mockDeck.onViewStateChange({ viewState: { longitude, latitude: 60, zoom: 12 } }));
    const padded = [23.5, 59.5, 25.5, 61.5];

    test('is loaded by itself where there are few enough points', async () => {
        serve(drawingOf([1, 3], { step: 2 }));
        render(<MapComponent />);
        await waitFor(() => expect(drawn()).toEqual([1, 3]));
        findArea.mockResolvedValue(padded);
        getDrawing.mockResolvedValue(drawingOf([1, 2, 3], { step: 2 }));

        await waitFor(() => expect(drawn()).toEqual([1, 2, 3]));
        expect(findArea).toHaveBeenCalledWith(expect.objectContaining({ areas: [padded, mockBounds], maxPoints: 200000 }));
        expect(getDrawing).toHaveBeenLastCalledWith(expect.objectContaining({ maxPoints: 200000, area: padded }));
        expect(screen.queryByText('Loading points')).not.toBeInTheDocument();

        // Nothing more is needed while the view stays inside the area.
        findArea.mockClear();
        await move(24.6);
        await act(() => new Promise((resolve) => setTimeout(resolve, 400)));
        expect(findArea).not.toHaveBeenCalled();
    });

    test('is removed again when there are too many', async () => {
        serve(drawingOf([1, 3], { step: 2 }));
        findArea.mockResolvedValue([24.2, 60, 25, 61]); // less than what is visible, as after zooming out
        render(<MapComponent />);
        await waitFor(() => expect(getDrawing).toHaveBeenCalledTimes(2));
        findArea.mockResolvedValue(null);
        await move(24.6);

        await waitFor(() => expect(getDrawing).toHaveBeenLastCalledWith(expect.objectContaining({ area: null })));
    });

    test('is not needed when every point is already there', async () => {
        serve();
        render(<MapComponent />);
        await waitFor(() => expect(drawn()).toEqual([1, 3]));
        await act(() => new Promise((resolve) => setTimeout(resolve, 400)));

        expect(findArea).not.toHaveBeenCalled();
    });
});

describe('drawing', () => {
    test('filtering hides points without sending their positions again', async () => {
        serve();
        render(<MapComponent />);
        await waitFor(() => expect(opacities()).toEqual([255, 255]));
        const positions = layer('scatterplot-layer').data.attributes.getPosition;
        userEvent.click(screen.getByRole('button', { name: /^Activities/ }));
        userEvent.click(await screen.findByRole('switch', { name: 'Show Walking' }));

        expect(opacities()).toEqual([0, 255]);
        expect(layer('scatterplot-layer').data.attributes.getPosition).toBe(positions);
    });

    test('lines have the chosen width, also between thinned points', async () => {
        store('layers.v2', { lines: { visible: true, opacity: 20, width: 3 } });
        serve(drawingOf([1, 3, 4], { step: 50 }));
        getLines.mockResolvedValue({ colors: new Uint8Array(8), widths: Float32Array.of(1, 0) });
        render(<MapComponent />);

        await waitFor(() => expect(layer('line-layer')).toMatchObject({ widthScale: 3, data: { length: 2 } }));
        const { getSourcePosition, getTargetPosition, getWidth } = layer('line-layer').data.attributes;
        expect([getSourcePosition.value[0], getTargetPosition.value[0]]).toEqual([1, 3]);
        expect([...getWidth.value]).toEqual([1, 0]);
    });

    test('shows what is under the cursor, and highlights an activity when clicked', async () => {
        serve();
        findPoint.mockResolvedValue({ type: 'Walking', activityId: 'a', time: 0 });
        getActivity.mockResolvedValue({ points: Float64Array.of(1, 60, 0), sources: new Float64Array(0), targets: new Float64Array(0) });
        render(<MapComponent />);
        await waitFor(() => expect(drawn()).toEqual([1, 3]));
        await act(async () => mockDeck.onHover(cursor));
        expect(screen.getByRole('tooltip')).toHaveTextContent('Walking');
        expect(findPoint).toHaveBeenCalledWith(expect.objectContaining({ lng: 24.5, lat: 60.5, zoom: 12 }));
        expect(getActivity).not.toHaveBeenCalled();

        await act(async () => mockDeck.onClick(cursor));
        await waitFor(() => expect(layer('highlight-point-layer').data.length).toBe(1));
        expect(getActivity).toHaveBeenCalledWith(expect.objectContaining({ activityId: 'a' }));
        userEvent.click(screen.getByRole('button', { name: 'Turn off' }));
        expect(layer('highlight-point-layer')).toBeUndefined();
    });

    test('points under the credits of the map do not react', async () => {
        serve();
        render(<MapComponent />);
        await waitFor(() => expect(drawn()).toEqual([1, 3]));
        const credits = document.createElement('div');
        credits.className = 'maplibregl-ctrl';
        const event = { srcEvent: { target: credits } };
        await act(async () => {
            mockDeck.onHover(cursor, event);
            mockDeck.onClick(cursor, event);
        });

        expect(findPoint).not.toHaveBeenCalled();
    });

    test('looks for one point at a time, and for the newest position next', async () => {
        serve();
        render(<MapComponent />);
        await waitFor(() => expect(drawn()).toEqual([1, 3]));
        const first = pending();
        findPoint.mockReturnValueOnce(first.promise).mockResolvedValue({ type: 'Running', activityId: 'b', time: 0 });
        await act(async () => { for (let x = 1; x <= 5; x++) mockDeck.onHover({ ...cursor, x }); });
        expect(findPoint).toHaveBeenCalledTimes(1);
        await act(async () => first.resolve(null));

        expect(findPoint).toHaveBeenCalledTimes(2);
        expect(screen.getByRole('tooltip')).toHaveTextContent('Running');
    });

    test('an answer that comes after the map has moved is not shown', async () => {
        serve();
        render(<MapComponent />);
        await waitFor(() => expect(drawn()).toEqual([1, 3]));
        const late = pending();
        findPoint.mockReturnValueOnce(late.promise);
        await act(async () => { mockDeck.onHover(cursor); });
        await act(async () => mockDeck.onViewStateChange({ viewState: { longitude: 1, latitude: 60, zoom: 12 } }));
        await act(async () => late.resolve({ type: 'Walking', activityId: 'a', time: 0 }));

        expect(screen.queryByRole('tooltip')).not.toBeInTheDocument();
    });
});

describe('importing files', () => {
    test('is not offered when the data comes from the API', async () => {
        serve();
        render(<MapComponent />);
        await waitFor(() => expect(drawn()).toEqual([1, 3]));

        expect(screen.queryByRole('button', { name: 'Import files' })).not.toBeInTheDocument();
    });

    test('loads the points again after an import', async () => {
        mockLocal.value = true;
        serve(drawingOf([]));
        render(<MapComponent />);
        await waitFor(() => expect(screen.queryByText('Loading points')).not.toBeInTheDocument());
        expect(drawn()).toEqual([]);

        serve();
        importFiles.mockResolvedValue({ added: 2, found: 2, sources: ['activity'], read: 1, broken: 0, unsupported: 0, withoutPosition: 0, alreadyImported: 0 });
        userEvent.upload(screen.getByLabelText('Files to import'), [new File(['x'], 'a.tcx')]);

        await waitFor(() => expect(drawn()).toEqual([1, 3]));
        expect(screen.getByText('Added 2 points.')).toBeInTheDocument();
    });

    test('deleting the data leaves the map', async () => {
        mockLocal.value = true;
        serve();
        getStoredData.mockResolvedValue({ points: 2, activities: 1, bytes: 60, files: [{ name: 'a.zip', size: 1, importedAt: 1 }], isProtected: true });
        deleteStoredData.mockResolvedValue();
        const onLeave = vi.fn();
        render(<MapComponent onLeave={onLeave} />);
        userEvent.click(screen.getByRole('button', { name: 'Settings' }));
        userEvent.click(await screen.findByRole('button', { name: 'Delete everything' }));
        userEvent.click(screen.getByRole('button', { name: 'Delete' }));

        await waitFor(() => expect(onLeave).toHaveBeenCalledTimes(1));
    });
});

describe('starting with local data', () => {
    const start = { source: 'location_history', bounds: [24, 60, 24.1, 60.1] };
    beforeEach(() => {
        mockLocal.value = true;
        serve();
    });

    test('opens at the given area and source, without saving the choice', async () => {
        render(<MapComponent start={start} />);
        await waitFor(() => expect(drawn()).toEqual([1, 3]));

        expect(mockDeck.viewState.longitude).toBeCloseTo(24.05);
        expect(mockDeck.viewState.latitude).toBeCloseTo(60.05, 2);
        expect(getDrawing).toHaveBeenCalledWith(expect.objectContaining({ source: 'location_history' }));
        expect(localStorage.getItem('fit-history-viewer.settings')).toBeNull();
    });

    test('an example offers to use own files instead of importing to it', async () => {
        const onLeave = vi.fn();
        render(<MapComponent start={start} isExample onLeave={onLeave} />);
        await waitFor(() => expect(drawn()).toEqual([1, 3]));

        expect(screen.queryByRole('button', { name: 'Import files' })).not.toBeInTheDocument();
        userEvent.click(screen.getByRole('button', { name: 'Use your own files' }));
        expect(onLeave).toHaveBeenCalledTimes(1);
    });
});
