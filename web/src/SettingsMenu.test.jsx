import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import SettingsMenu from './SettingsMenu';

const openSettings = (useLocationHistory = false, highlightOnHover = true, lowPerformance = true) => {
    const onChange = vi.fn();
    render(<SettingsMenu settings={{ useLocationHistory, highlightOnHover, lowPerformance }} onChange={onChange} />);
    userEvent.click(screen.getByRole('button', { name: 'Settings' }));
    return onChange;
};

test('the panel stays closed until the icon is pressed', () => {
    render(<SettingsMenu settings={{ useLocationHistory: false, highlightOnHover: true, lowPerformance: true }} onChange={() => {}} />);

    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
    userEvent.click(screen.getByRole('button', { name: 'Settings' }));
    expect(screen.getByRole('switch', { name: 'Use location history' })).not.toBeChecked();
});

test('the toggle reports the chosen source', () => {
    const onChange = openSettings();

    userEvent.click(screen.getByRole('switch', { name: 'Use location history' }));

    expect(onChange).toHaveBeenCalledWith({ useLocationHistory: true });
});

test('the highlight toggle turns hover highlighting off', () => {
    const onChange = openSettings();

    const toggle = screen.getByRole('switch', { name: 'Highlight on hover' });
    expect(toggle).toBeChecked();
    userEvent.click(toggle);

    expect(onChange).toHaveBeenCalledWith({ highlightOnHover: false });
});

test('says when only clicking highlights', () => {
    openSettings(false, false);

    expect(screen.getByText('Only clicking highlights a path')).toBeInTheDocument();
});

test('the low performance toggle turns the point limit off', () => {
    const onChange = openSettings();

    const toggle = screen.getByRole('switch', { name: 'Low performance mode' });
    expect(toggle).toBeChecked();
    expect(screen.getByText('Showing all points only when zoomed in')).toBeInTheDocument();
    userEvent.click(toggle);

    expect(onChange).toHaveBeenCalledWith({ lowPerformance: false });
});

test('says when all points are shown', () => {
    openSettings(false, true, false);

    expect(screen.getByText('Showing all points')).toBeInTheDocument();
});

test('shows which source is in use', () => {
    openSettings(true);

    expect(screen.getByText('Showing location history')).toBeInTheDocument();
});

test('Escape and pressing outside close the panel', () => {
    openSettings();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();

    userEvent.click(screen.getByRole('button', { name: 'Settings' }));
    expect(screen.getAllByRole('switch').length).toBeGreaterThan(0);
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('switch')).not.toBeInTheDocument();
});
