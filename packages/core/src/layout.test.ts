import { describe, expect, it } from "vitest";
import { LANDMARKS, MAX_PAYLOAD_SYMBOLS, createPayloadCellLayout } from "./layout.js";

describe("v2 long-range reference geometry", () => {
  it("keeps every reference primitive inside its reserved central region", () => {
    const cells = createPayloadCellLayout(MAX_PAYLOAD_SYMBOLS);
    for (const cell of cells) {
      const extent = cell.primitive === "capsule" ? cell.size * 1.3 : cell.size;
      expect(cell.center.x - extent).toBeGreaterThanOrEqual(220);
      expect(cell.center.x + extent).toBeLessThanOrEqual(780);
      expect(cell.center.y - extent).toBeGreaterThanOrEqual(220);
      expect(cell.center.y + extent).toBeLessThanOrEqual(780);
      for (const landmark of LANDMARKS) {
        expect(
          Math.hypot(cell.center.x - landmark.center.x, cell.center.y - landmark.center.y)
        ).toBeGreaterThan(80);
      }
    }
  });
});
