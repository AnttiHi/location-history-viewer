import { toMapStyle } from './mapStyles';

test.each([
    ['dark', 'dark'],
    ['light', 'light'],
    ['streets', 'streets'],
    ['mapbox://styles/mapbox/dark-v11', 'dark'],
    ['mapbox://styles/mapbox/light-v11', 'light'],
    ['mapbox://styles/mapbox/satellite-v9', 'satellite'],
    ['something else', 'dark'],
    [undefined, 'dark'],
])('a saved style of %s becomes %s', (saved, style) => {
    expect(toMapStyle(saved)).toBe(style);
});
