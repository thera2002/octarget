import { describe, expect, it } from "vitest";
import { runOffCenterSweep } from "./off-center-sweep.js";

describe("runOffCenterSweep", () => {
  it("tolerates the target drifting well off frame center", () => {
    const [point] = runOffCenterSweep({ offsetsPx: [500] });
    expect(point?.detected).toBe(true);
    expect(point?.decoded).toBe(true);
  });

  it("fails once the target starts leaving the frame", () => {
    const [point] = runOffCenterSweep({ offsetsPx: [560] });
    expect(point?.detected).toBe(false);
    expect(point?.decoded).toBe(false);
  });
});
