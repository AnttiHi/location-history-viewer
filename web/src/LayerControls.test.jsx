import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import LayerControls from './LayerControls';

const layers = {
    map: { visible: true, opacity: 100, style: 'dark' },
    lines: { visible: true, opacity: 20, width: 1 },
    points: { visible: false, opacity: 50, size: 1 },
    heatmap: { visible: true, opacity: 100, radius: 30, intensity: 1, threshold: 0.03 },
};

function Controls({ onChange = () => {} }) {
    const [openMenus, setOpenMenus] = useState({});
    return (
        <LayerControls
            layers={layers}
            onChange={onChange}
            openMenus={openMenus}
            onToggleMenu={(id) => setOpenMenus((prev) => ({ ...prev, [id]: !prev[id] }))}
        />
    );
}

test('lists the layers in order between the other menus', () => {
    render(
        <LayerControls
            layers={layers}
            onChange={() => {}}
            openMenus={{}}
            onToggleMenu={() => {}}
            before={<button>Dates</button>}
            after={<button>Activities</button>}
        />
    );

    const names = screen.getAllByRole('button').filter((button) => button.textContent).map((button) => button.textContent.replace(/(Off|\d+%)$/, ""));
    expect(names).toEqual(['Dates', 'Map', 'Points', 'Lines', 'Heatmap', 'Activities']);
});

test('shows a menu with an on/off switch for each layer', () => {
    render(<Controls />);

    expect(screen.getByRole('switch', { name: 'Show Map' })).toBeChecked();
    expect(screen.getByRole('switch', { name: 'Show Lines' })).toBeChecked();
    expect(screen.getByRole('switch', { name: 'Show Points' })).not.toBeChecked();
    expect(screen.getByRole('switch', { name: 'Show Heatmap' })).toBeChecked();
});

test('reports a layer being switched without expanding its menu', () => {
    const onChange = vi.fn();
    render(<Controls onChange={onChange} />);

    userEvent.click(screen.getByRole('switch', { name: 'Show Points' }));

    expect(onChange).toHaveBeenCalledWith('points', { visible: true });
    expect(screen.getByRole('button', { name: /Points/ })).toHaveAttribute('aria-expanded', 'false');
});

test('expands only the menu that was clicked', () => {
    render(<Controls />);

    userEvent.click(screen.getByRole('button', { name: /Heatmap/ }));

    expect(screen.getByRole('button', { name: /Heatmap/ })).toHaveAttribute('aria-expanded', 'true');
    expect(screen.getByRole('button', { name: /Lines/ })).toHaveAttribute('aria-expanded', 'false');
});

test('the button for small screens shows the controls until pressed again or Escape', () => {
    render(<Controls />);
    const button = screen.getByRole('button', { name: 'Layers and filters' });
    expect(button).toHaveAttribute('aria-expanded', 'false');

    userEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    userEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'false');

    userEvent.click(button);
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(button).toHaveAttribute('aria-expanded', 'false');
});

test('offers the map styles and reports the chosen one', () => {
    const onChange = vi.fn();
    render(<Controls onChange={onChange} />);
    userEvent.click(screen.getByRole('button', { name: /^Map/ }));
    const picker = screen.getByRole('combobox', { name: 'Style' });

    expect(picker).toHaveDisplayValue('Dark');
    userEvent.selectOptions(picker, 'Light');

    expect(onChange).toHaveBeenCalledWith('map', { style: 'light' });
});
