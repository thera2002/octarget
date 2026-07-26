import { describe, expect, it } from "vitest";
import { createGuidanceSession } from "./guidance.js";

describe("guidance session", () => {
  it("emits immediate direction and preserves a nearby track", () => {
    const session = createGuidanceSession();
    const first = session.observe(observation(0.2));
    const second = session.observe(observation(0.24));

    expect(first.direction).toBe("left");
    expect(first.event).toEqual({ type: "target-acquired", trackId: 1 });
    expect(second.trackId).toBe(first.trackId);
    expect(second.event).toBeUndefined();
  });

  it("starts a new track for a spatially incompatible target and reports loss", () => {
    const session = createGuidanceSession({ maximumMissedFrames: 2 });
    const first = session.observe(observation(0.2));
    const second = session.observe(observation(0.8));
    session.observe(undefined);
    const lost = session.observe(undefined);

    expect(second.trackId).toBeGreaterThan(first.trackId);
    expect(lost.event).toEqual({ type: "target-lost", trackId: second.trackId });
  });
});

function observation(centerX: number) {
  return {
    centerX,
    centerY: 0.5,
    targetWidthPixels: 120,
    targetWidthFraction: 0.1,
    detectionConfidence: 0.9
  };
}
