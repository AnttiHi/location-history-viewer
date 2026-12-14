import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import MapComponent from './MapComponent';
import { deleteStoredData, getCount, getDateRange, getPoints, getStoredData, getTypes, importFiles } from './data';

const mockBounds = [24, 60, 25, 61];
let mockLayers;
let mockViewState;

const mockLocal = vi.hoisted(() => ({ value: false }));
vi.mock('./data', () => ({
    getCount: vi.fn(), getDateRange: vi.fn(), getPoints: vi.fn(), getTypes: vi.fn(), importFiles: vi.fn(),
    deleteStoredData: vi.fn(), getStoredData: vi.fn(),
    get isLocal() { return mockLocal.value; },
}));
// Drawing needs WebGL, so these only keep what they are given.
vi.mock('@deck.gl/react', async () => {
    const React = await import('react');
    return {
        DeckGL: ({ ref, layers, viewState }) => {
            mockLayers = layers;
            mockViewState = viewState;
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

const point = (id, lat = 65, lng = 25.5) => ({
    id,
    geojson: { type: 'Point', coordinates: [lat, lng] },
    timestamp: new Date(Date.UTC(2024, 0, 1, 10, 0, id)).toISOString(),
    type: 'Walking',
    activity_id: 'a',
});
const drawnIds = () => mockLayers.find((layer) => layer?.id === 'scatterplot-layer').data.map((d) => d.id);
const loadArea = () => userEvent.click(screen.getByRole('button', { name: 'Load full detail here' }));

// A promise settled by the test, to look at what happens in between.
function pending() {
    const result = {};
    result.promise = new Promise((resolve, reject) => Object.assign(result, { resolve, reject }));
    return result;
}

// Answers the first load, and lets area requests be answered by the test.
function serve({ points = [point(1), point(3)], step = 2, areaCount = 1, areaPoints = [] } = {}) {
    getDateRange.mockResolvedValue({ first_timestamp: null, last_timestamp: null });
    getTypes.mockResolvedValue([{ type: 'Walking', count: 4 }]);
    getCount.mockImplementation(async ({ bounds }) => (bounds ? { count: areaCount, step: 1 } : { count: points.length, step }));
    getPoints.mockImplementation(async ({ bounds }) => (bounds ? areaPoints : points));
}

beforeEach(() => {
    mockLocal.value = false;
    localStorage.clear();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => vi.restoreAllMocks());

describe('loading', () => {
    test('shows progress until the points are drawn', async () => {
        serve();
        const points = pending();
        getPoints.mockReturnValue(points.promise);
        render(<MapComponent />);

        await waitFor(() => expect(screen.getByText('0 / 2')).toBeInTheDocument());
        await act(async () => points.resolve([point(1), point(3)]));

        expect(screen.queryByText('Loading points')).not.toBeInTheDocument();
        expect(drawnIds()).toEqual([1, 3]);
        expect(getPoints).toHaveBeenCalledTimes(1);
        expect(getPoints).toHaveBeenCalledWith(expect.objectContaining({ source: 'activity', maxPoints: 200000, page: 1 }));
    });

    test('asks for the next page after a full one', async () => {
        serve();
        const fullPage = new Array(500000).fill(point(1));
        getPoints.mockImplementation(async ({ page }) => (page === 1 ? fullPage : [point(2)]));
        render(<MapComponent />);

        await waitFor(() => expect(screen.queryByText('Loading points')).not.toBeInTheDocument(), { timeout: 20000 });

        expect(getPoints.mock.calls.map(([{ page }]) => page)).toEqual([1, 2]);
        expect(drawnIds()).toHaveLength(500001);
    }, 30000);

    test('says so when the points cannot be loaded', async () => {
        serve();
        getPoints.mockRejectedValue(new Error('no connection'));
        render(<MapComponent />);

        expect(await screen.findByText('Could not load all points')).toBeInTheDocument();
    });

    test('draws the points even if the other requests fail', async () => {
        serve();
        [getDateRange, getTypes, getCount].forEach((request) => request.mockRejectedValue(new Error('no connection')));
        render(<MapComponent />);

        await waitFor(() => expect(drawnIds()).toEqual([1, 3]));
        expect(screen.queryByText('Could not load all points')).not.toBeInTheDocument();
    });
});

describe('cancelling', () => {
    test('switching source cancels the old load without reporting it as failed', async () => {
        serve();
        const old = pending();
        getPoints.mockImplementation(({ source }) => (source === 'activity' ? old.promise : Promise.resolve([point(7)])));
        render(<MapComponent />);
        const { signal } = getPoints.mock.calls[0][0];
        expect(signal.aborted).toBe(false);

        userEvent.click(screen.getByRole('button', { name: 'Settings' }));
        userEvent.click(screen.getByLabelText('Use location history'));
        expect(signal.aborted).toBe(true);
        await act(async () => old.reject(new Error('aborted')));

        await waitFor(() => expect(drawnIds()).toEqual([7]));
        expect(screen.queryByText('Could not load all points')).not.toBeInTheDocument();
    });

    test('turning off low performance mode loads again without a limit', async () => {
        serve();
        render(<MapComponent />);
        const { signal } = getPoints.mock.calls[0][0];

        userEvent.click(screen.getByRole('button', { name: 'Settings' }));
        userEvent.click(screen.getByLabelText('Low performance mode'));

        expect(signal.aborted).toBe(true);
        await waitFor(() => expect(getPoints).toHaveBeenLastCalledWith(expect.objectContaining({ maxPoints: null, page: 1 })));
        await waitFor(() => expect(screen.queryByText('Loading points')).not.toBeInTheDocument());
    });

    test('leaving the page cancels the load and the area', async () => {
        serve();
        const { unmount } = render(<MapComponent />);
        await screen.findByRole('button', { name: 'Load full detail here' });
        getCount.mockReturnValue(pending().promise);
        loadArea();

        unmount();

        expect(getPoints.mock.calls[0][0].signal.aborted).toBe(true);
        expect(getCount.mock.calls.at(-1)[0].signal.aborted).toBe(true);
    });
});

describe('loading an area', () => {
    test('swaps the thinned points inside it for all of them, until cleared', async () => {
        // The first point is outside the area and the second inside.
        serve({ points: [point(1), point(3, 60.5, 24.5)], areaPoints: [point(2, 60.5, 24.5), point(3, 60.5, 24.5), point(4, 60.5, 24.5)] });
        render(<MapComponent />);
        await screen.findByRole('button', { name: 'Load full detail here' });
        loadArea();

        expect(await screen.findByText(/Full detail loaded: 3 points/)).toBeInTheDocument();
        expect(drawnIds()).toEqual([1, 2, 3, 4]);
        const request = getPoints.mock.calls.at(-1)[0];
        expect(request).toMatchObject({ source: 'activity', bounds: mockBounds, page: 1, limit: 200000 });
        expect(request.maxPoints).toBeUndefined();

        userEvent.click(screen.getByRole('button', { name: 'Clear' }));
        expect(drawnIds()).toEqual([1, 3]);
    });

    test('does not load the points of an area that has too many', async () => {
        serve({ areaCount: 200001 });
        render(<MapComponent />);
        await screen.findByRole('button', { name: 'Load full detail here' });
        loadArea();

        expect(await screen.findByText(/zoom in to have at most/)).toBeInTheDocument();
        expect(getPoints).toHaveBeenCalledTimes(1);
    });

    test('says so when it fails, and keeps the points', async () => {
        serve();
        render(<MapComponent />);
        await screen.findByRole('button', { name: 'Load full detail here' });
        getCount.mockRejectedValue(new Error('no connection'));
        loadArea();

        expect(await screen.findByText(/Could not load this area/)).toBeInTheDocument();
        expect(drawnIds()).toEqual([1, 3]);
    });

    test('is not offered when every point is already loaded', async () => {
        serve({ step: 1 });
        render(<MapComponent />);
        await waitFor(() => expect(screen.queryByText('Loading points')).not.toBeInTheDocument());

        expect(screen.queryByRole('button', { name: 'Load full detail here' })).not.toBeInTheDocument();
    });
});

describe('importing files', () => {
    test('is not offered when the data comes from the API', async () => {
        serve();
        render(<MapComponent />);
        await waitFor(() => expect(drawnIds()).toEqual([1, 3]));

        expect(screen.queryByRole('button', { name: 'Import files' })).not.toBeInTheDocument();
    });

    test('loads the points again after an import', async () => {
        mockLocal.value = true;
        serve({ points: [] });
        render(<MapComponent />);
        await waitFor(() => expect(screen.queryByText('Loading points')).not.toBeInTheDocument());
        expect(drawnIds()).toEqual([]);

        serve();
        importFiles.mockResolvedValue({ added: 2, found: 2, sources: ['activity'], read: 1, broken: 0, unsupported: 0, withoutPosition: 0, alreadyImported: 0 });
        userEvent.upload(screen.getByLabelText('Files to import'), [new File(['x'], 'a.tcx')]);

        await waitFor(() => expect(drawnIds()).toEqual([1, 3]));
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
        await waitFor(() => expect(drawnIds()).toEqual([1, 3]));

        expect(mockViewState.longitude).toBeCloseTo(24.05);
        expect(mockViewState.latitude).toBeCloseTo(60.05, 2);
        expect(getPoints).toHaveBeenCalledWith(expect.objectContaining({ source: 'location_history' }));
        expect(localStorage.getItem('fit-history-viewer.settings')).toBeNull();
    });

    test('an example offers to use own files instead of importing to it', async () => {
        const onLeave = vi.fn();
        render(<MapComponent start={start} isExample onLeave={onLeave} />);
        await waitFor(() => expect(drawnIds()).toEqual([1, 3]));

        expect(screen.queryByRole('button', { name: 'Import files' })).not.toBeInTheDocument();
        userEvent.click(screen.getByRole('button', { name: 'Use your own files' }));
        expect(onLeave).toHaveBeenCalledTimes(1);
    });
});
