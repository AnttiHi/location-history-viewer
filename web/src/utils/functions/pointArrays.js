// A number for each point of a drawing, in the form deck.gl takes instead of an object per point.

// The visible types by their index in typeNames.
const visibleTypes = ({ typeNames }, hiddenTypes) => typeNames.map((name) => !hiddenTypes.includes(name));

// Red, green, blue and opacity of each point. Those that are filtered out are transparent, so that their
// positions do not have to be sent to the GPU again. rgbOf gives the colour of a type.
export function colorPoints(drawing, { times: [from, to], hiddenTypes }, rgbOf) {
    const { length, times, types, typeNames } = drawing;
    const isVisible = visibleTypes(drawing, hiddenTypes);
    const rgb = typeNames.map(rgbOf);
    const colors = new Uint8Array(length * 4);
    for (let i = 0; i < length; i++) {
        if (!isVisible[types[i]] || times[i] < from || times[i] > to) continue;
        const [r, g, b] = rgb[types[i]];
        colors[i * 4] = r;
        colors[i * 4 + 1] = g;
        colors[i * 4 + 2] = b;
        colors[i * 4 + 3] = 255;
    }
    return colors;
}

// How much each point counts in the heatmap, which is nothing for those that are filtered out.
// A thinned point stands for all those left out, so a detailed area does not look busier.
export function weighPoints(drawing, { times: [from, to], hiddenTypes }) {
    const { length, step, times, types, detailed } = drawing;
    const isVisible = visibleTypes(drawing, hiddenTypes);
    const weights = new Float32Array(length);
    for (let i = 0; i < length; i++) {
        if (isVisible[types[i]] && times[i] >= from && times[i] <= to) weights[i] = detailed?.[i] ? 1 : step;
    }
    return weights;
}
