/**
 * @vitest-environment node
 */
// The node environment has the real abort signals, which jsdom lacks parts of.
const BOUNDS = [24.5, 60.1, 25.5, 60.3];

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

test('leaves out the limit and area when there are none', async () => {
    await (await loadApi()).getCount({ source: 'activity', maxPoints: null, signal: signal() });

    expect(requested()).toEqual({ address: 'http://localhost:3001/locations/count', params: { source: 'activity' } });
});

test('passes on the limit, area and page', async () => {
    await (await loadApi()).getPoints({ source: 'activity', maxPoints: 200, bounds: BOUNDS, page: 2, limit: 50, signal: signal() });

    expect(requested()).toEqual({
        address: 'http://localhost:3001/locations',
        params: {
            source: 'activity', max_points: '200', page: '2', limit: '50',
            minLng: '24.5', minLat: '60.1', maxLng: '25.5', maxLat: '60.3',
        },
    });
});

test('returns the response as it is', async () => {
    respond({ count: 5, step: 2 });

    await expect((await loadApi()).getCount({ source: 'activity', signal: signal() })).resolves.toEqual({ count: 5, step: 2 });
});

test('rejects when the server answers with an error', async () => {
    respond({ error: 'Internal Server Error' }, { ok: false, status: 500 });

    await expect((await loadApi()).getTypes({ source: 'activity', signal: signal() })).rejects.toThrow('Request to /locations/types failed: 500');
});

test('hands the signal to the request, and rejects when cancelled while reading the response', async () => {
    const controller = new AbortController();
    respond(null, { json: async () => { controller.abort(); return []; } });

    await expect((await loadApi()).getPoints({ source: 'activity', page: 1, limit: 50, signal: controller.signal }))
        .rejects.toMatchObject({ name: 'AbortError' });
    expect(fetchMock.mock.calls[0][1].signal).toBe(controller.signal);
});
