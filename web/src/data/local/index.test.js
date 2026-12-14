/**
 * @vitest-environment node
 */
// Workers are replaced by ones that the test answers for.
let workers;
let local;

class FakeWorker {
    constructor(url) {
        this.url = String(url);
        this.sent = [];
        this.terminated = false;
        workers.push(this);
    }
    postMessage(message) { this.sent.push(message); }
    terminate() { this.terminated = true; }
    answer(data) { this.onmessage({ data }); }
}

beforeEach(async () => {
    workers = [];
    vi.stubGlobal('Worker', FakeWorker);
    vi.resetModules();
    local = await import('./index');
});

afterEach(() => vi.unstubAllGlobals());

const stats = { read: 1, broken: 0, unsupported: 0, withoutPosition: 0, alreadyImported: 0 };

test('each answer goes to its own question, in any order', async () => {
    const { signal } = new AbortController();
    const types = local.getTypes({ source: 'activity', signal });
    const count = local.getDrawing({ source: 'activity', maxPoints: 5, signal });
    const [worker] = workers;

    expect(workers).toHaveLength(1);
    expect(worker.sent[1]).toMatchObject({ method: 'getDrawing', args: { source: 'activity', maxPoints: 5 } });
    worker.answer({ id: worker.sent[1].id, result: 'count' });
    worker.answer({ id: worker.sent[0].id, result: 'types' });

    await expect(types).resolves.toBe('types');
    await expect(count).resolves.toBe('count');
});

test('rejects when cancelled, and ignores the late answer', async () => {
    const controller = new AbortController();
    const types = local.getTypes({ source: 'activity', signal: controller.signal });
    controller.abort();

    await expect(types).rejects.toMatchObject({ name: 'AbortError' });
    workers[0].answer({ id: workers[0].sent[0].id, result: [] });
    await expect(local.getTypes({ source: 'activity', signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' });
    expect(workers[0].sent).toHaveLength(1);
});

test('rejects when the worker fails', async () => {
    const { signal } = new AbortController();
    const types = local.getTypes({ source: 'activity', signal });
    const count = local.getDrawing({ source: 'activity', signal });
    workers[0].answer({ id: workers[0].sent[0].id, error: { name: 'VersionError', message: 'no such thing' } });
    workers[0].onerror({ message: 'stopped' });

    await expect(types).rejects.toMatchObject({ name: 'VersionError', message: 'no such thing' });
    await expect(count).rejects.toThrow('stopped');
});

// Starts an import and answers the question about what is already there.
async function startImport(options = {}) {
    const onProgress = vi.fn();
    const result = local.importFiles({ files: ['file'], onProgress, signal: new AbortController().signal, ...options });
    result.catch(() => {}); // the test looks at it later
    const [dataWorker] = workers;
    expect(dataWorker.sent[0].method).toBe('getKnownKeys');
    dataWorker.answer({ id: dataWorker.sent[0].id, result: ['known'] });
    await vi.waitFor(() => expect(workers).toHaveLength(2));
    return { result, onProgress, dataWorker, importer: workers[1] };
}

test('an import hands its points to the data worker, and asks the browser to keep them', async () => {
    const persist = vi.fn().mockResolvedValue(true);
    vi.stubGlobal('navigator', { storage: { persist, estimate: async () => ({ quota: 100, usage: 30 }) } });
    const { emptyDataset } = await import('./columns');
    const { result, onProgress, dataWorker, importer } = await startImport();
    expect(importer.sent).toEqual([{ files: ['file'], knownKeys: ['known'], maxBytes: 70 }]);
    const progress = { stage: 'reading', done: 0.5, points: 3 };
    importer.answer({ progress });
    expect(onProgress).toHaveBeenCalledWith(progress);

    const files = [{ key: 'a', contents: ['b'] }];
    importer.answer({ result: { datasets: { activity: { ...emptyDataset(), length: 7 } }, files, stats } });
    await vi.waitFor(() => expect(dataWorker.sent).toHaveLength(2));
    expect(importer.terminated).toBe(true);
    expect(onProgress).toHaveBeenLastCalledWith({ stage: 'saving', done: 1, points: 7 });
    expect(dataWorker.sent[1]).toMatchObject({ method: 'add', args: { datasets: { activity: { length: 7 } }, files } });
    expect(persist).not.toHaveBeenCalled();

    dataWorker.answer({ id: dataWorker.sent[1].id, result: { added: 5 } });
    await expect(result).resolves.toEqual({ added: 5, found: 7, sources: ['activity'], ...stats });
    expect(persist).toHaveBeenCalledTimes(1);
});

test('saves nothing when no file was read', async () => {
    const { result, dataWorker, importer } = await startImport();
    importer.answer({ result: { datasets: {}, files: [], stats } });

    await expect(result).resolves.toEqual({ added: 0, found: 0, sources: [], ...stats });
    expect(dataWorker.sent).toHaveLength(1);
});

test('cancelling an import stops its worker and adds nothing', async () => {
    const controller = new AbortController();
    const { result, dataWorker, importer } = await startImport({ signal: controller.signal });
    controller.abort();

    await expect(result).rejects.toMatchObject({ name: 'AbortError' });
    expect(importer.terminated).toBe(true);
    expect(dataWorker.sent).toHaveLength(1);
});

test('a failed import stops its worker and adds nothing', async () => {
    const { result, dataWorker, importer } = await startImport();
    importer.answer({ error: { name: 'QuotaExceededError', message: 'full' } });

    await expect(result).rejects.toMatchObject({ name: 'QuotaExceededError', message: 'full' });
    expect(importer.terminated).toBe(true);
    expect(dataWorker.sent).toHaveLength(1);
});

test('tells what is saved, and whether the browser protects it', async () => {
    const ask = async () => {
        const stored = local.getStoredData({ signal: new AbortController().signal });
        const { id } = workers[0].sent.at(-1);
        workers[0].answer({ id, result: { points: 3, bytes: 90 } });
        return stored;
    };
    vi.stubGlobal('navigator', { storage: { persisted: async () => true, estimate: async () => ({ quota: 100, usage: 40 }) } });
    await expect(ask()).resolves.toEqual({ points: 3, bytes: 40, isProtected: true });
    // Not offered on http addresses.
    vi.stubGlobal('navigator', {});
    await expect(ask()).resolves.toEqual({ points: 3, bytes: 90, isProtected: false });
});

describe('an import worker that cannot be loaded', () => {
    afterEach(() => vi.useRealTimers());

    test('is reported by most browsers', async () => {
        const { result, importer } = await startImport();
        importer.onerror({});

        await expect(result).rejects.toMatchObject({ name: 'WorkerStartError' });
        expect(importer.terminated).toBe(true);
    });

    test('is given up on when the browser says nothing', async () => {
        vi.useFakeTimers();
        const { result, importer } = await startImport();
        await vi.advanceTimersByTimeAsync(30000);

        await expect(result).rejects.toMatchObject({ name: 'WorkerStartError' });
        expect(importer.terminated).toBe(true);
    });

    test('is not confused with one that takes long to read', async () => {
        vi.useFakeTimers();
        const { result, importer } = await startImport();
        importer.answer({ ready: true });
        await vi.advanceTimersByTimeAsync(60000);
        expect(importer.terminated).toBe(false);
        importer.answer({ result: { datasets: {}, files: [], stats } });

        await expect(result).resolves.toMatchObject({ added: 0 });
    });
});

test('the example is given to the data worker without importing it', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('zip')));
    const { emptyDataset } = await import('./columns');
    const opened = local.openExample({ signal: new AbortController().signal });
    await vi.waitFor(() => expect(workers).toHaveLength(1));
    expect(workers[0].sent[0].files).toMatchObject([{ name: 'example.zip' }]);
    workers[0].answer({ result: { datasets: { activity: emptyDataset() }, files: [], stats } });
    await vi.waitFor(() => expect(workers).toHaveLength(2));
    expect(workers[1].sent).toMatchObject([{ method: 'openPreview', args: { activity: {} } }]);
    workers[1].answer({ id: workers[1].sent[0].id });

    await opened;
});

test('says so when the example cannot be loaded', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response('', { status: 404 })));

    await expect(local.openExample({ signal: new AbortController().signal })).rejects.toThrow('404');
    expect(workers).toHaveLength(0);
});
