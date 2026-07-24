import { encodeTarget, type SampledSymbol } from "@octarget/core";
import { describe, expect, it } from "vitest";
import { createScanSession } from "./session.js";

describe("scan session", () => {
  it("emits approach once while the target remains undersampled", () => {
    const session = createScanSession();
    const first = session.observe({ detectionConfidence: 0.9, targetWidthPixels: 320 });
    const second = session.observe({ detectionConfidence: 0.9, targetWidthPixels: 350 });

    expect(first.phase).toBe("approach");
    expect(first.event).toEqual({
      type: "approach",
      targetWidthPixels: 320,
      reason: "undersampled"
    });
    expect(second.event).toBeUndefined();
  });

  it("fuses evidence and emits one CRC-validated identified event", () => {
    const target = encodeTarget({
      payload: { type: "id", namespace: 7, identifier: 42n }
    });
    const session = createScanSession({ minimumEvidenceFrames: 3 });
    const observation = {
      detectionConfidence: 0.9,
      targetWidthPixels: 800,
      samples: samplesFor(target.symbols)
    };

    expect(session.observe(observation).phase).toBe("confirming");
    expect(session.observe(observation).phase).toBe("confirming");
    const identified = session.observe(observation);
    expect(identified.phase).toBe("identified");
    expect(identified.event).toMatchObject({ type: "identified", evidenceFrames: 3 });
    expect(session.observe(observation).event).toBeUndefined();
  });

  it("identifies from one CRC-validated high-quality frame", () => {
    const target = encodeTarget({
      payload: { type: "id", namespace: 7, identifier: 42n }
    });
    const session = createScanSession();

    const update = session.observe({
      detectionConfidence: 0.95,
      targetWidthPixels: 800,
      samples: samplesFor(target.symbols),
      meanSampleConfidence: 0.96,
      outlineContrast: 0.7
    });

    expect(update.phase).toBe("identified");
    expect(update.event).toMatchObject({ type: "identified", evidenceFrames: 1 });
  });
});

function samplesFor(symbols: Uint8Array): readonly SampledSymbol[] {
  return Array.from(symbols, (symbol, index) => ({
    index,
    probabilityZero: symbol === 0 ? 0.98 : 0.02,
    probabilityOne: symbol === 1 ? 0.98 : 0.02,
    confidence: 0.96
  }));
}
