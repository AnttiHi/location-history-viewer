import { render, screen } from '@testing-library/react';
import HoverTooltip from './HoverTooltip';

const point = { type: 'Frisbee_disc', time: new Date(2023, 2, 5, 12, 4).getTime() };
const placement = { x: 100, y: 100, width: 1000, height: 800, colors: {} };

test('shows the activity and time of the point', () => {
    render(<HoverTooltip point={point} {...placement} />);

    expect(screen.getByRole('tooltip')).toHaveTextContent('Frisbee disc');
    expect(screen.getByRole('tooltip')).toHaveTextContent(new Date(2023, 2, 5, 12, 4).toLocaleString());
});

test('stays on screen near the right and bottom edges', () => {
    render(<HoverTooltip point={point} {...placement} x={950} y={780} />);

    expect(screen.getByRole('tooltip').style.transform).toBe('translate(-100%, -100%)');
});

test('points without a type count as Other', () => {
    render(<HoverTooltip point={{ time: 0 }} {...placement} />);

    expect(screen.getByRole('tooltip')).toHaveTextContent('Other');
});
