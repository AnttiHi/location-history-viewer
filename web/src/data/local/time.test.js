import { parseTime } from './time';

test.each([
    ['2024-03-01T10:00:00.250Z', Date.UTC(2024, 2, 1, 10, 0, 0, 250)],
    ['2024-03-01T10:00:00.123456Z', Date.UTC(2024, 2, 1, 10, 0, 0, 123)],
    ['2024-03-01T10:00:00', Date.UTC(2024, 2, 1, 10)],
    [' 2024-03-01 10:00:00 ', Date.UTC(2024, 2, 1, 10)],
    ['2024-03-01T10:00:00+03:00', Date.UTC(2024, 2, 1, 7)],
    ['2024-03-01T10:00:00-0330', Date.UTC(2024, 2, 1, 13, 30)],
    ['2024-03-01T10:00:00+03', Date.UTC(2024, 2, 1, 7)],
])('reads %s, as UTC when it has no zone', (text, expected) => {
    expect(parseTime(text)).toBe(expected);
});

test.each(['', 'yesterday', '2024-13-01T10:00:00Z', '1 March 2024'])('does not read "%s"', (text) => {
    expect(parseTime(text)).toBeNaN();
});
