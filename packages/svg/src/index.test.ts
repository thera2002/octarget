import { createHash } from "node:crypto";
import { encodeTarget } from "@octarget/core";
import { describe, expect, it } from "vitest";
import { renderTargetSvg } from "./index.js";

describe("SVG renderer", () => {
  const target = encodeTarget({
    payload: { type: "id", namespace: 7, identifier: 42n },
    errorCorrection: "high"
  });

  it("is byte-for-byte deterministic", () => {
    const first = renderTargetSvg(target, {
      physicalWidthMm: 180,
      includeHumanLabel: true,
      label: "Museum object 42",
      includeMetadata: true
    });
    expect(
      renderTargetSvg(target, {
        physicalWidthMm: 180,
        includeHumanLabel: true,
        label: "Museum object 42",
        includeMetadata: true
      })
    ).toBe(first);
  });

  it("matches the v0 golden digest", () => {
    const svg = renderTargetSvg(target, {
      physicalWidthMm: 180,
      includeHumanLabel: true,
      label: "Museum object 42",
      includeMetadata: true
    });
    expect(createHash("sha256").update(svg).digest("hex")).toBe(
      "4f96d621ed08d79767f0d9baa81ffbc75169055a6173a627f4f8736274033a29"
    );
  });

  it("escapes untrusted labels and emits no active content", () => {
    const svg = renderTargetSvg(target, {
      includeHumanLabel: true,
      label: '<script>alert("x")</script>'
    });
    expect(svg).not.toContain("<script>");
    expect(svg).toContain("&lt;script&gt;");
    expect(svg).not.toMatch(/javascript:|<image|<foreignObject/i);
  });
});
