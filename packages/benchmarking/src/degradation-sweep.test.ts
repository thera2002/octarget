import { describe, expect, it } from "vitest";
import { runDegradationSweep } from "./degradation-sweep.js";

describe("runDegradationSweep", () => {
  it("runs deterministic named degradations through the full pipeline", () => {
    const first = runDegradationSweep({
      cases: [
        { name: "baseline", degradation: {} },
        { name: "blurred", degradation: { motionBlurPx: 3, noiseSigma: 4, seed: 7 } }
      ]
    });
    const second = runDegradationSweep({
      cases: [
        { name: "baseline", degradation: {} },
        { name: "blurred", degradation: { motionBlurPx: 3, noiseSigma: 4, seed: 7 } }
      ]
    });

    expect(first.map((point) => point.name)).toEqual(["baseline", "blurred"]);
    expect(first).toEqual(second);
    expect(first[0]?.detected).toBe(true);
    expect(first[0]?.decoded).toBe(true);
  });
});