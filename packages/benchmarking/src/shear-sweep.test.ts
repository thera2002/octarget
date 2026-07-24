import { describe, expect, it } from "vitest";
import { runShearSweep } from "./shear-sweep.js";

describe("runShearSweep", () => {
  it("tolerates steep out-of-plane tilt", () => {
    const [point] = runShearSweep({ degrees: [70] });
    expect(point?.detected).toBe(true);
    expect(point?.decoded).toBe(true);
  });

  it("fails once tilt approaches grazing incidence", () => {
    const [point] = runShearSweep({ degrees: [80] });
    expect(point?.detected).toBe(false);
    expect(point?.decoded).toBe(false);
  });
});
