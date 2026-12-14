import { WebMercatorViewport } from '@deck.gl/core';
import { fitBounds } from './fitBounds';

const size = { width: 400, height: 800, padding: [100, 50], maxZoom: 16 };

test.each([
    [[24, 60, 25, 60.1]],
    [[24, 60, 24.1, 62]],
    [[-70, -40, -60, -10]],
])('shows all of %j, as large as it fits', (bounds) => {
    const viewport = new WebMercatorViewport({ width: 400, height: 800, ...fitBounds(bounds, size) });
    const [left, bottom] = viewport.project([bounds[0], bounds[1]]);
    const [right, top] = viewport.project([bounds[2], bounds[3]]);

    expect((left + right) / 2).toBeCloseTo(200, 1);
    expect((top + bottom) / 2).toBeCloseTo(400, 1);
    expect(Math.max((right - left) / 200, (bottom - top) / 700)).toBeCloseTo(1, 2);
});

test('does not zoom in without end to a single point', () => {
    expect(fitBounds([24, 60, 24, 60], size)).toMatchObject({ longitude: 24, zoom: 16 });
});
