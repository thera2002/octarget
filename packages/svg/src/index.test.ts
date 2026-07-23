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

  it("matches the v1 golden digest", () => {
    const svg = renderTargetSvg(target, {
      physicalWidthMm: 180,
      includeHumanLabel: true,
      label: "Museum object 42",
      includeMetadata: true
    });
    expect(createHash("sha256").update(svg).digest("hex")).toBe(
      "ebe3d4945b9dceb51dbc90756ac5e8849230508f3947fea7b577462cf98da31e"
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

  it("centers a v1 target on an A4 portrait page without changing its symbols", () => {
    const svg = renderTargetSvg(target, {
      physicalWidthMm: 190,
      page: "a4-portrait",
      includeHumanLabel: true
    });
    expect(svg).toContain('width="210mm" height="297mm" viewBox="0 0 210 297"');
    expect(svg).toContain('id="page-target"');
    expect(svg).toContain('data-cell="351"');
    expect(svg).toContain('data-landmark="4"');
  });
});
