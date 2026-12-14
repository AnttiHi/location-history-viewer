import { render, screen } from '@testing-library/react';
import App from './App';

vi.mock('./MapComponent', () => ({ default: () => <div>The map</div> }));

test('shows the map', async () => {
    render(<App />);

    expect(await screen.findByText('The map')).toBeInTheDocument();
});
