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

const stats = { read: 1, broken: 0, unsupported: 0, withoutPosition: 0 };

test('each answer goes to its own question, in any order', async () => {
    const { signal } = new AbortController();
    const types = local.getTypes({ source: 'activity', signal });
    const count = local.getCount({ source: 'activity', maxPoints: 5, signal });
    const [worker] = workers;

    expect(workers).toHaveLength(1);
    expect(worker.sent[1]).toMatchObject({ method: 'getCount', args: { source: 'activity', maxPoints: 5 } });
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
    const count = local.getCount({ source: 'activity', signal });
    workers[0].answer({ id: workers[0].sent[0].id, error: 'no such thing' });
    workers[0].onerror({ message: 'stopped' });

    await expect(types).rejects.toThrow('no such thing');
    await expect(count).rejects.toThrow('stopped');
});

test('an import hands its points to the data worker', async () => {
    const { emptyDataset } = await import('./columns');
    const onProgress = vi.fn();
    const result = local.importFiles({ files: ['file'], onProgress, signal: new AbortController().signal });
    const [importer] = workers;
    const progress = { stage: 'reading', done: 0.5, points: 3 };
    importer.answer({ progress });
    expect(onProgress).toHaveBeenCalledWith(progress);

    importer.answer({ result: { datasets: { activity: { ...emptyDataset(), length: 7 } }, stats } });
    await vi.waitFor(() => expect(workers).toHaveLength(2));
    expect(importer.terminated).toBe(true);
    expect(workers[1].url).toContain('dataWorker');
    expect(workers[1].sent).toMatchObject([{ method: 'add', args: { activity: { length: 7 } } }]);

    workers[1].answer({ id: workers[1].sent[0].id, result: { added: 5 } });
    await expect(result).resolves.toEqual({ added: 5, found: 7, ...stats });
});

test('cancelling an import stops its worker and adds nothing', async () => {
    const controller = new AbortController();
    const result = local.importFiles({ files: ['file'], onProgress: () => {}, signal: controller.signal });
    controller.abort();

    await expect(result).rejects.toMatchObject({ name: 'AbortError' });
    expect(workers).toHaveLength(1);
    expect(workers[0].terminated).toBe(true);
});

test('a failed import stops its worker and adds nothing', async () => {
    const result = local.importFiles({ files: ['file'], onProgress: () => {}, signal: new AbortController().signal });
    workers[0].answer({ error: 'Array buffer allocation failed' });

    await expect(result).rejects.toThrow('Array buffer allocation failed');
    expect(workers).toHaveLength(1);
    expect(workers[0].terminated).toBe(true);
});
