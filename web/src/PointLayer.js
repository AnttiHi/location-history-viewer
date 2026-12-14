import { ScatterplotLayer } from "@deck.gl/layers";

// Leaves out transparent points, which would otherwise take as long to draw as visible ones.
export default class PointLayer extends ScatterplotLayer {
    static layerName = "PointLayer";

    getShaders() {
        const shaders = super.getShaders();
        // Outside the screen, so that no pixels are drawn.
        const inject = { ...shaders.inject, "vs:#main-end": "if (instanceFillColors.a == 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);" };
        return { ...shaders, inject };
    }
}
