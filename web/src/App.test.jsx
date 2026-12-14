import { render, screen } from '@testing-library/react';
import App from './App';

vi.mock('./MapComponent', () => ({ default: () => <div>The map</div> }));

test('shows the map', () => {
    render(<App />);

    expect(screen.getByText('The map')).toBeInTheDocument();
});
