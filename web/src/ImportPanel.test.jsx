import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ImportPanel from './ImportPanel';
import { importFiles } from './data';

vi.mock('./data', () => ({ importFiles: vi.fn() }));

const file = new File(['x'], 'takeout.zip');
const result = { added: 0, found: 0, sources: ['activity'], read: 0, broken: 0, unsupported: 0, withoutPosition: 0, alreadyImported: 0 };
const pick = () => userEvent.upload(screen.getByLabelText('Files to import'), [file]);
const untilCancelled = ({ signal }) => new Promise((_, reject) => {
    signal.addEventListener('abort', () => reject(new Error('cancelled')));
});

function setup() {
    const onImported = vi.fn();
    return { onImported, ...render(<ImportPanel onImported={onImported} />) };
}

test('shows progress, and says when points were added', async () => {
    let finish;
    importFiles.mockImplementation(({ onProgress }) => {
        onProgress({ stage: 'reading', done: 0.256, points: 1200 });
        return new Promise((resolve) => { finish = resolve; });
    });
    const { onImported } = setup();
    pick();

    expect(importFiles).toHaveBeenCalledWith(expect.objectContaining({ files: [file] }));
    expect(screen.getByRole('status')).toHaveTextContent('Keep this page open');
    expect(screen.getByRole('progressbar', { name: 'Import progress' })).toHaveValue(0.256);
    // The separator in the number depends on the language of the computer.
    expect(screen.getByText(/^25%, 1\D?200 points$/)).toBeInTheDocument();
    expect(onImported).not.toHaveBeenCalled();

    await act(async () => finish({ ...result, added: 1, found: 3, read: 2, broken: 1 }));
    expect(screen.getByRole('status')).toHaveTextContent('Added 1 point. 1 file was broken and skipped.');
    expect(onImported).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Import files' })).toBeInTheDocument();
});

test.each([
    [{ found: 3, read: 1 }, 'Everything in these files was already here.'],
    [{ alreadyImported: 9 }, 'Everything in these files was already here.'],
    [{ alreadyImported: 9, broken: 2 }, 'Everything in these files was already here. 2 files were broken and skipped.'],
    [{ read: 1, withoutPosition: 1 }, 'These files have no activities with both a route and times.'],
    [{ broken: 1 }, 'These files could not be read. They may be damaged.'],
    [{ unsupported: 1 }, 'No activities or location history found. Choose a Google Takeout zip, or .tcx, .gpx, .fit, .kml or .json files.'],
])('explains why nothing was added: %o', async (changes, message) => {
    importFiles.mockResolvedValue({ ...result, ...changes });
    const { onImported } = setup();
    pick();

    expect(await screen.findByText(message)).toBeInTheDocument();
    expect(onImported).not.toHaveBeenCalled();
});

describe('after importing location history', () => {
    const history = { ...result, added: 5, found: 5, sources: ['location_history'], read: 1 };

    test('offers to show it', async () => {
        importFiles.mockResolvedValue(history);
        const onShowLocationHistory = vi.fn();
        render(<ImportPanel onImported={() => {}} onShowLocationHistory={onShowLocationHistory} />);
        pick();
        userEvent.click(await screen.findByRole('button', { name: 'Show location history' }));

        expect(onShowLocationHistory).toHaveBeenCalledTimes(1);
        expect(screen.queryByText('Added 5 points.')).not.toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Import files' })).toBeInTheDocument();
    });

    test('does not offer it when the map already shows it', async () => {
        importFiles.mockResolvedValue(history);
        setup();
        pick();

        expect(await screen.findByText('Added 5 points.')).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Show location history' })).not.toBeInTheDocument();
    });
});

test('the message can be dismissed', async () => {
    importFiles.mockResolvedValue({ ...result, broken: 1 });
    setup();
    expect(screen.queryByRole('button', { name: 'Dismiss' })).not.toBeInTheDocument();
    pick();
    userEvent.click(await screen.findByRole('button', { name: 'Dismiss' }));

    expect(screen.getByRole('status')).toBeEmptyDOMElement();
    expect(screen.queryByRole('button', { name: 'Dismiss' })).not.toBeInTheDocument();
});

test('says so when the import fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    importFiles.mockRejectedValue(new Error('Array buffer allocation failed'));
    setup();
    pick();

    expect(await screen.findByText(/The import failed/)).toBeInTheDocument();
});

test.each([
    ['QuotaExceededError', /not enough storage space, so nothing was added/],
    ['WorkerStartError', /an ad blocker may be stopping it/],
])('explains a %s', async (name, message) => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    importFiles.mockRejectedValue(Object.assign(new Error('failed'), { name }));
    setup();
    pick();

    expect(await screen.findByText(message)).toBeInTheDocument();
});

test('cannot be cancelled while saving', () => {
    importFiles.mockImplementation(({ onProgress }) => {
        onProgress({ stage: 'saving', done: 1, points: 5 });
        return new Promise(() => {});
    });
    setup();
    pick();

    expect(screen.getByText('Saving…')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Cancel' })).not.toBeInTheDocument();
});

test('can be cancelled', async () => {
    importFiles.mockImplementation(untilCancelled);
    const { onImported } = setup();
    pick();
    userEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(await screen.findByText('Import cancelled')).toBeInTheDocument();
    expect(onImported).not.toHaveBeenCalled();
});

test('leaving the page cancels the import', () => {
    importFiles.mockImplementation(untilCancelled);
    const { unmount } = setup();
    pick();
    unmount();

    expect(importFiles.mock.calls[0][0].signal.aborted).toBe(true);
});
