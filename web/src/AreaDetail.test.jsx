import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import AreaDetail from './AreaDetail';

const renderDetail = (props) => {
    const handlers = { onLoad: vi.fn(), onClear: vi.fn() };
    render(<AreaDetail status="idle" count={null} maxPoints={200} loadedCount={null} {...handlers} {...props} />);
    return handlers;
};

test('the button loads the area and there is nothing to clear yet', () => {
    const { onLoad } = renderDetail();

    userEvent.click(screen.getByRole('button', { name: 'Load full detail here' }));

    expect(onLoad).toHaveBeenCalled();
    expect(screen.queryByRole('button', { name: 'Clear' })).not.toBeInTheDocument();
});

test('a loaded area can be cleared', () => {
    const { onClear } = renderDetail({ loadedCount: 150 });

    expect(screen.getByRole('status')).toHaveTextContent('Full detail loaded: 150 points');
    userEvent.click(screen.getByRole('button', { name: 'Clear' }));

    expect(onClear).toHaveBeenCalled();
});

test('cannot be pressed again while loading', () => {
    renderDetail({ status: 'loading' });

    expect(screen.getByRole('button', { name: 'Loading full detail…' })).toBeDisabled();
});

test('asks to zoom in when the area has too many points', () => {
    renderDetail({ status: 'tooMany', count: 900 });

    expect(screen.getByRole('status')).toHaveTextContent('900 points here, zoom in to have at most 200');
});

test('says so when loading failed', () => {
    renderDetail({ status: 'failed' });

    expect(screen.getByRole('status')).toHaveTextContent('Could not load this area');
});
