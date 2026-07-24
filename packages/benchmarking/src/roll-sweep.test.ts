import { describe, expect, it } from "vitest";
import { runRollSweep } from "./roll-sweep.js";

describe("runRollSweep", () => {
  it("is rotation-invariant at representative angles", () => {
    const points = runRollSweep({ degrees: [0, 90, 180] });
    for (const point of points) {
      expect(point.detected).toBe(true);
      expect(point.decoded).toBe(true);
    }
  });
});
