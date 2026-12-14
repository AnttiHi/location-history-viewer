import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import StoredData from './StoredData';
import { deleteStoredData, getStoredData } from './data';

vi.mock('./data', () => ({ deleteStoredData: vi.fn(), getStoredData: vi.fn() }));

const files = (count) => Array.from({ length: count }, (_, i) => ({ name: `export-${i}.zip`, size: 1, importedAt: 1e12 - i }));
const stored = { points: 1, activities: 2, bytes: 110.4e6, files: files(1), isProtected: false };
const button = (name) => screen.findByRole('button', { name });

function setup(result) {
    getStoredData.mockResolvedValue(result);
    const onDeleted = vi.fn();
    render(<StoredData onDeleted={onDeleted} />);
    return onDeleted;
}

test('shows what is saved', async () => {
    setup(stored);

    expect(await screen.findByText('1 point, 2 activities')).toBeInTheDocument();
    expect(screen.getByText('About 110 MB, saved only in this browser')).toBeInTheDocument();
    expect(screen.getByText('export-0.zip')).toBeInTheDocument();
    expect(screen.getByText(/may remove this if space runs low/)).toBeInTheDocument();
});

test('lists only the latest of many files', async () => {
    setup({ ...stored, files: files(7) });

    const list = within(await screen.findByRole('list', { name: 'Imported files' }));
    expect(list.getAllByRole('listitem')).toHaveLength(6);
    expect(list.getByText('and 2 other files')).toBeInTheDocument();
});

test('offers nothing to delete when there is nothing', async () => {
    setup({ points: 0, activities: 0, bytes: 0, files: [], isProtected: false });

    expect(await screen.findByText('Nothing imported yet')).toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
});

test('asks before deleting', async () => {
    const onDeleted = setup(stored);
    userEvent.click(await button('Delete everything'));
    expect(screen.getByText(/This cannot be undone/)).toBeInTheDocument();
    userEvent.click(await button('Keep'));
    expect(deleteStoredData).not.toHaveBeenCalled();

    deleteStoredData.mockResolvedValue();
    userEvent.click(await button('Delete everything'));
    userEvent.click(await button('Delete'));
    await waitFor(() => expect(onDeleted).toHaveBeenCalledTimes(1));
    expect(deleteStoredData).toHaveBeenCalledTimes(1);
});

test('says so when reading or deleting fails', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const onDeleted = setup(stored);
    deleteStoredData.mockRejectedValue(new Error('no'));
    userEvent.click(await button('Delete everything'));
    userEvent.click(await button('Delete'));
    expect(await screen.findByText('Could not delete the data.')).toBeInTheDocument();
    expect(onDeleted).not.toHaveBeenCalled();

    getStoredData.mockRejectedValue(new Error('no'));
    render(<StoredData onDeleted={() => {}} />);
    expect(await screen.findByText('Could not read the saved data.')).toBeInTheDocument();
});
