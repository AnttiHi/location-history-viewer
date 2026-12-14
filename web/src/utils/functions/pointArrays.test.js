import { colorPoints, weighPoints } from './pointArrays';

const drawing = {
    length: 4,
    step: 5,
    times: Float64Array.of(1, 2, 3, 4),
    types: Uint16Array.of(0, 1, 0, 0),
    typeNames: ['Walking', 'Running'],
    detailed: Uint8Array.of(0, 0, 1, 0),
};
const filter = { times: [1, 3], hiddenTypes: ['Running'] };

test('points have the colour of their type, and those filtered out are transparent', () => {
    const colors = colorPoints(drawing, filter, (type) => (type === 'Walking' ? [1, 2, 3] : [4, 5, 6]));

    expect([...colors]).toEqual([1, 2, 3, 255, 0, 0, 0, 0, 1, 2, 3, 255, 0, 0, 0, 0]);
});

test('thinned points count for those left out, and those filtered out for nothing', () => {
    expect([...weighPoints(drawing, filter)]).toEqual([5, 0, 1, 0]);
    expect([...weighPoints({ ...drawing, step: 1, detailed: null }, filter)]).toEqual([1, 0, 1, 0]);
});
