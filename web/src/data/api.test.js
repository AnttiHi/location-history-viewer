/**
 * @vitest-environment node
 */
// The node environment has the real abort signals, which jsdom lacks parts of.

let fetchMock;
const signal = () => new AbortController().signal;
const respond = (body, init = {}) => fetchMock.mockResolvedValue({ ok: true, status: 200, json: async () => body, ...init });

async function loadApi(address = 'http://localhost:3000/') {
    global.window = { location: new URL(address) };
    // The address is read when the module is loaded.
    vi.resetModules();
    return import('./api');
}

function requested() {
    const url = new URL(fetchMock.mock.calls[0][0]);
    return { address: url.origin + url.pathname, params: Object.fromEntries(url.searchParams) };
}

beforeEach(() => {
    fetchMock = vi.fn();
    global.fetch = fetchMock;
    respond([]);
});

afterEach(() => {
    delete global.window;
});

test('asks the machine that served the page', async () => {
    await (await loadApi('http://192.168.1.5:3000/')).getTypes({ source: 'activity', signal: signal() });

    expect(requested()).toEqual({ address: 'http://192.168.1.5:3001/locations/types', params: { source: 'activity' } });
});

test('goes through the HTTPS server on a secure page', async () => {
    await (await loadApi('https://192.168.1.5:3443/')).getDateRange({ source: 'location_history', signal: signal() });

    expect(requested()).toEqual({ address: 'https://192.168.1.5:3443/api/timestamps', params: { source: 'location_history' } });
});

const point = (second, lat, id = 'a') => ({
    geojson: { type: 'Point', coordinates: [lat, 25] },
    timestamp: new Date(second * 1000).toISOString(),
    type: 'Walking',
    activity_id: id,
});
// Answers as the API does, with every other point left out when there is a limit.
function serve(points) {
    fetchMock.mockImplementation(async (address) => {
        const { pathname, searchParams } = new URL(address);
        const isInArea = ({ geojson: { coordinates: [lat] } }) => (
            !searchParams.has('minLat') || (lat >= Number(searchParams.get('minLat')) && lat <= Number(searchParams.get('maxLat')))
        );
        const step = searchParams.has('max_points') ? 2 : 1;
        const found = points.filter(isInArea).filter((_, i) => i % step === 0);
        return { ok: true, json: async () => (pathname.endsWith('/count') ? { count: found.length, step } : found) };
    });
}
const paramsOf = (call) => Object.fromEntries(new URL(fetchMock.mock.calls[call][0]).searchParams);
const seconds = ({ times }) => [...times].map((time) => time / 1000);

test('loads every point without a limit, and tells how far it is', async () => {
    serve([point(1, 60), point(2, 60.1, 'b')]);
    const onProgress = vi.fn();
    const drawing = await (await loadApi()).getDrawing({ source: 'activity', onProgress, signal: signal() });

    expect(seconds(drawing)).toEqual([1, 2]);
    expect([...drawing.positions]).toEqual([25, 60, 0, 25, 60.1, 0]);
    expect(paramsOf(0)).toEqual({ source: 'activity' });
    expect(paramsOf(1)).toEqual({ source: 'activity', page: '1', limit: '500000' });
    expect(onProgress.mock.calls).toEqual([[{ loaded: 0, total: 2 }], [{ loaded: 2, total: 2 }]]);
});

test('adds all points of an area to the thinned ones, without loading those again', async () => {
    serve([1, 2, 3, 4, 5, 6, 7].map((second) => point(second, 60 + second / 10)));
    const api = await loadApi();
    const selection = { source: 'activity', maxPoints: 4, signal: signal() };
    expect(seconds(await api.getDrawing(selection))).toEqual([1, 3, 5, 7]);
    fetchMock.mockClear();
    const drawing = await api.getDrawing({ ...selection, area: [24, 60.25, 26, 60.45] });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(paramsOf(0)).toMatchObject({ minLng: '24', minLat: '60.25', maxLng: '26', maxLat: '60.45' });
    expect(seconds(drawing)).toEqual([1, 3, 4, 5, 7]);
    expect([...drawing.detailed]).toEqual([0, 1, 1, 0, 0]);
    expect((await api.findPoint({
        id: drawing.id, lng: 25, lat: 60.4, zoom: 15, radius: 10,
        filter: { times: [-Infinity, Infinity], hiddenTypes: [], points: true, lines: false },
    })).time).toBe(4000);
});

test('finds the first area with few enough points', async () => {
    serve([point(1, 60), point(2, 60.1), point(3, 60.2)]);
    const areas = [[24, 60, 26, 61], [24, 60.05, 26, 61]];
    const find = async (maxPoints) => (await loadApi()).findArea({ source: 'activity', areas, maxPoints, signal: signal() });

    expect(await find(3)).toEqual(areas[0]);
    expect(await find(2)).toEqual(areas[1]);
    expect(await find(1)).toBeNull();
});

test('rejects when the server answers with an error', async () => {
    respond({ error: 'Internal Server Error' }, { ok: false, status: 500 });

    await expect((await loadApi()).getTypes({ source: 'activity', signal: signal() })).rejects.toThrow('Request to /locations/types failed: 500');
});

test('hands the signal to the request, and rejects when cancelled while reading the response', async () => {
    const controller = new AbortController();
    respond(null, { json: async () => { controller.abort(); return []; } });

    await expect((await loadApi()).getTypes({ source: 'activity', signal: controller.signal }))
        .rejects.toMatchObject({ name: 'AbortError' });
    expect(fetchMock.mock.calls[0][1].signal).toBe(controller.signal);
});
