import { render, screen } from '@testing-library/react';
import LoadingDialog from './LoadingDialog';

test('shows loaded points out of the total', () => {
    render(<LoadingDialog loaded={5} total={30} failed={false} />);

    expect(screen.getByRole('status')).toHaveTextContent("5 / 30");
});

test('still shows the loaded points when the total is unknown', () => {
    render(<LoadingDialog loaded={500} total={null} failed={false} />);

    expect(screen.getByRole('status')).toHaveTextContent('500 / ?');
});

test('says so when loading failed', () => {
    render(<LoadingDialog loaded={500} total={3000} failed={true} />);

    expect(screen.getByText('Could not load all points')).toBeInTheDocument();
});
