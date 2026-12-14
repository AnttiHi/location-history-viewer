import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ActivityMenu, DateMenu } from './FilterControls';
import { hexToHsv, hsvToHex } from './utils/functions/color';

const activities = [{ type: 'Walking', count: 3000 }, { type: 'Frisbee_disc', count: 5 }];

const renderActivities = (props = {}) => {
    const handlers = { onHiddenChange: vi.fn(), onColorChange: vi.fn() };
    render(<ActivityMenu activities={activities} hidden={[]} colors={{}} open onToggle={() => {}} {...handlers} {...props} />);
    return handlers;
};

test('switching an activity off adds it to the hidden list', () => {
    const { onHiddenChange } = renderActivities();

    userEvent.click(screen.getByRole('switch', { name: 'Show Frisbee disc' }));

    expect(onHiddenChange).toHaveBeenCalledWith(['Frisbee_disc']);
});

test('switching a hidden activity on removes it from the hidden list', () => {
    const { onHiddenChange } = renderActivities({ hidden: ['Walking', 'Frisbee_disc'] });

    userEvent.click(screen.getByRole('switch', { name: 'Show Walking' }));

    expect(onHiddenChange).toHaveBeenCalledWith(['Frisbee_disc']);
});

test('the circle opens the wheel, and a chosen colour is saved on release', () => {
    const { onColorChange } = renderActivities({ colors: { Walking: '#ff0000' } });

    userEvent.click(screen.getByRole('button', { name: 'Choose Walking colour' }));
    const wheel = screen.getByRole('slider', { name: 'Walking hue and saturation' });
    fireEvent.keyDown(wheel, { key: 'ArrowRight' });

    expect(onColorChange).not.toHaveBeenCalled();
    fireEvent.keyUp(wheel, { key: 'ArrowRight' });
    expect(onColorChange).toHaveBeenCalledWith('Walking', hsvToHex({ h: 5, s: 1, v: 1 }));
});

test('colours survive conversion to the wheel and back', () => {
    for (const color of ['#de6f32', '#285af4', '#9646de', '#c8ff78', '#000000', '#ffffff']) {
        expect(hsvToHex(hexToHsv(color))).toBe(color);
    }
});

describe('date menu', () => {
    const limits = { min: '2018-06-02', max: '2026-09-15' };
    const renderDates = (dateRange = { from: '', to: '' }) => {
        const onChange = vi.fn();
        render(<DateMenu dateRange={dateRange} limits={limits} onChange={onChange} open onToggle={() => {}} />);
        return onChange;
    };

    test('shows the edges of the data when no filter is set', () => {
        renderDates();

        expect(screen.getByLabelText('From')).toHaveValue('2018-06-02');
        expect(screen.getByLabelText('To')).toHaveValue('2026-09-15');
        expect(screen.queryByRole('button', { name: 'Show all dates' })).not.toBeInTheDocument();
    });

    test('a chosen date filters once the field is left', () => {
        const onChange = renderDates();

        fireEvent.change(screen.getByLabelText('From'), { target: { value: '2020-01-01' } });
        fireEvent.blur(screen.getByLabelText('From'));

        expect(onChange).toHaveBeenCalledWith({ from: '2020-01-01' });
    });

    test('a date at the edge of the data leaves that side open', () => {
        const onChange = renderDates({ from: '', to: '2020-01-01' });

        fireEvent.change(screen.getByLabelText('To'), { target: { value: '2026-09-15' } });
        fireEvent.blur(screen.getByLabelText('To'));

        expect(onChange).toHaveBeenCalledWith({ to: '' });
    });

    test('the reset clears both dates', () => {
        const onChange = renderDates({ from: '2020-01-01', to: '' });

        userEvent.click(screen.getByRole('button', { name: 'Show all dates' }));

        expect(onChange).toHaveBeenCalledWith({ from: '', to: '' });
    });
});
