import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import LocateButton from './LocateButton';

test('pressing the button asks to centre the map', () => {
    const onClick = vi.fn();
    render(<LocateButton onClick={onClick} />);

    userEvent.click(screen.getByRole('button', { name: 'Centre on my location' }));

    expect(onClick).toHaveBeenCalledTimes(1);
});
