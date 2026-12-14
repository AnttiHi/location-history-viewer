import { act, createEvent, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from './App';
import { closeExample, getStart, importFiles, openExample } from './data';

const renderMap = vi.hoisted(() => vi.fn());
vi.mock('./MapComponent', () => ({ default: (props) => renderMap(props) }));
vi.mock('./data', () => ({ closeExample: vi.fn(), getStart: vi.fn(), importFiles: vi.fn(), openExample: vi.fn() }));

const start = { source: 'activity', bounds: [24, 60, 25, 61] };
const result = { added: 5, found: 5, sources: ['activity'], read: 1, broken: 1, unsupported: 0, withoutPosition: 0, alreadyImported: 0 };
const file = new File(['x'], 'takeout.zip');
const locked = 'location-history-viewer.lockedActivity';
const setup = () => render(<App />);
const startScreen = () => screen.findByRole('heading', { name: 'See everywhere you have been' });

beforeEach(() => {
    localStorage.clear();
    vi.resetAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    renderMap.mockImplementation(({ onLeave }) => <button onClick={onLeave}>Leave the map</button>);
    closeExample.mockResolvedValue();
});

test('shows the map at once when there is data, and the start screen never', async () => {
    let answer;
    getStart.mockReturnValue(new Promise((resolve) => { answer = resolve; }));
    localStorage.setItem('location-history-viewer.settings', JSON.stringify({ useLocationHistory: true }));
    localStorage.setItem(locked, '1');
    setup();
    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
    expect(renderMap).not.toHaveBeenCalled();
    await act(async () => answer(start));

    await screen.findByText('Leave the map');
    expect(renderMap).toHaveBeenCalledWith(expect.objectContaining({ start }));
    expect(getStart).toHaveBeenCalledWith(expect.objectContaining({ preferredSource: 'location_history' }));
    expect(localStorage.getItem(locked)).toBe('1');
});

describe('without data', () => {
    beforeEach(() => getStart.mockResolvedValueOnce(null).mockResolvedValue(start));

    test('shows the start screen until files have been imported', async () => {
        importFiles.mockResolvedValue(result);
        setup();
        await startScreen();
        expect(renderMap).not.toHaveBeenCalled();
        userEvent.upload(screen.getByLabelText('Files to import'), [file]);

        await screen.findByText('Leave the map');
        expect(renderMap).toHaveBeenCalledWith(expect.objectContaining({ start, importResult: result }));
    });

    test('takes files dropped anywhere on the start screen', async () => {
        importFiles.mockReturnValue(new Promise(() => {}));
        setup();
        const heading = await startScreen();
        const dataTransfer = { types: ['Files'], files: [file] };
        const drop = createEvent.drop(heading, { dataTransfer });
        fireEvent.dragOver(heading, { dataTransfer });
        fireEvent(heading, drop);

        // Otherwise the browser would open the file.
        expect(drop.defaultPrevented).toBe(true);
        expect(importFiles).toHaveBeenCalledWith(expect.objectContaining({ files: [file] }));
        expect(screen.getByRole('progressbar')).toBeInTheDocument();
        fireEvent.drop(heading, { dataTransfer });
        expect(importFiles).toHaveBeenCalledTimes(1);
    });

    test('stays on the start screen and says why when nothing was found', async () => {
        importFiles.mockResolvedValue({ ...result, added: 0, found: 0, read: 0, broken: 0 });
        setup();
        await startScreen();
        userEvent.upload(screen.getByLabelText('Files to import'), [new File(['x'], 'takeout.tgz')]);

        expect(await screen.findByText(/with \.zip as the file type/)).toBeInTheDocument();
        expect(renderMap).not.toHaveBeenCalled();
    });

    test('shows an example, and forgets what was chosen in it when leaving', async () => {
        openExample.mockResolvedValue();
        setup();
        await startScreen();
        userEvent.click(screen.getByRole('button', { name: /Try it with an example/ }));
        const leave = await screen.findByText('Leave the map');
        expect(renderMap).toHaveBeenCalledWith(expect.objectContaining({ start, isExample: true }));
        localStorage.setItem(locked, '1');
        userEvent.click(leave);

        await startScreen();
        expect(closeExample).toHaveBeenCalledTimes(1);
        expect(localStorage.getItem(locked)).toBeNull();
    });

    test('says so when the example cannot be opened', async () => {
        openExample.mockRejectedValue(new Error('404'));
        setup();
        await startScreen();
        userEvent.click(screen.getByRole('button', { name: /Try it with an example/ }));

        expect(await screen.findByText(/The example could not be opened/)).toBeInTheDocument();
        expect(renderMap).not.toHaveBeenCalled();
    });
});

test('says so when the saved data cannot be opened', async () => {
    getStart.mockRejectedValue(new Error('broken'));
    localStorage.setItem(locked, '1');
    setup();

    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Your saved data could not be opened'));
    expect(localStorage.getItem(locked)).toBe('1');
});
