import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import LockedHighlight from './LockedHighlight';

const activity = { id: 'a', type: 'Frisbee_disc', time: new Date(2023, 2, 5).getTime() };

test('names the locked activity', () => {
    render(<LockedHighlight activity={activity} onTurnOff={() => {}} />);

    expect(screen.getByRole('status')).toHaveTextContent('Frisbee disc');
    expect(screen.getByRole('status')).toHaveTextContent(new Date(2023, 2, 5).toLocaleDateString());
});

test('the button turns the lock off', () => {
    const onTurnOff = vi.fn();
    render(<LockedHighlight activity={activity} onTurnOff={onTurnOff} />);

    userEvent.click(screen.getByRole('button', { name: 'Turn off' }));

    expect(onTurnOff).toHaveBeenCalled();
});
