import { createHash } from "node:crypto";
import { encodeTarget } from "@octarget/core";
import { describe, expect, it } from "vitest";
import { renderTargetSvg } from "./index.js";

describe("SVG renderer", () => {
  const target = encodeTarget({
    payload: { type: "id", namespace: 7, identifier: 42n }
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

  it("matches the v3 golden digest", () => {
    const svg = renderTargetSvg(target, {
      physicalWidthMm: 180,
      includeHumanLabel: true,
      label: "Museum object 42",
      includeMetadata: true
    });
    expect(createHash("sha256").update(svg).digest("hex")).toBe(
      "d9ce5a8151c6b8d899d59353dff11e55a0be8dc0058aeaf98906dc920447cde8"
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

  it("centers a v3 target on an A4 portrait page without changing its symbols", () => {
    const svg = renderTargetSvg(target, {
      physicalWidthMm: 190,
      page: "a4-portrait",
      includeHumanLabel: true
    });
    expect(svg).toContain('width="210mm" height="297mm" viewBox="0 0 210 297"');
    expect(svg).toContain('id="page-target"');
    expect(svg).toContain('data-cell="71"');
    expect(svg).toContain('data-landmark="4"');
  });
});
