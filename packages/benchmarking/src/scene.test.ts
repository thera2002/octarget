import { describe, expect, it } from "vitest";
import { rasterizeCanonicalTarget } from "./canonical-raster.js";
import { defaultTarget } from "./defaults.js";
import { composeScene } from "./scene.js";

describe("composeScene degradations", () => {
  it("applies deterministic post-capture degradations", () => {
    const canonical = rasterizeCanonicalTarget(defaultTarget());
    const options = {
      frameWidth: 128,
      frameHeight: 96,
      targetWidthPx: 80,
      degradation: {
        motionBlurPx: 3,
        motionBlurAngleDegrees: 20,
        defocusRadius: 1,
        noiseSigma: 4,
        illuminationGradientX: 18,
        illuminationGradientY: -12,
        dotGainRadius: 1,
        occlusions: [{ x: 10, y: 12, width: 8, height: 6, value: 99 }],
        seed: 20260726
      }
    };
    const clean = composeScene(canonical, {
      frameWidth: options.frameWidth,
      frameHeight: options.frameHeight,
      targetWidthPx: options.targetWidthPx
    });
    const first = composeScene(canonical, options);
    const second = composeScene(canonical, options);

    expect(first.data).toEqual(second.data);
    expect(first.data).not.toEqual(clean.data);
    expect(first.data[12 * options.frameWidth + 10]).toBe(99);
  });
});