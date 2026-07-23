import {
  CANONICAL_SIZE,
  LANDMARKS,
  createPayloadCellLayout,
  type EncodedTarget,
  type LandmarkDefinition,
  type PayloadCellDefinition,
  type Polarity
} from "@octarget/core";

export interface RenderTargetSvgOptions {
  readonly physicalWidthMm?: number;
  /** Places the complete target on a standard A4 portrait page. */
  readonly page?: "a4-portrait";
  readonly quietZone?: number;
  readonly polarity?: Polarity;
  readonly includeBackground?: boolean;
  readonly includeHumanLabel?: boolean;
  readonly label?: string;
  readonly identifierText?: string;
  readonly includeCropMarks?: boolean;
  readonly includePrintTestMarks?: boolean;
  readonly includeMetadata?: boolean;
}

const DEFAULT_WIDTH_MM = 180;
const DEFAULT_QUIET_ZONE = 55;

/**
 * Renders an encoded target as byte-stable, standalone SVG.
 *
 * Optional human text is XML-escaped and remains outside machine geometry.
 */
export function renderTargetSvg(
  encoded: EncodedTarget,
  options: RenderTargetSvgOptions = {}
): string {
  const widthMm = options.physicalWidthMm ?? DEFAULT_WIDTH_MM;
  const quietZone = options.quietZone ?? DEFAULT_QUIET_ZONE;
  validateOptions(widthMm, quietZone, options);
  const polarity = options.polarity ?? "dark-on-light";
  const ink = polarity === "dark-on-light" ? "#000" : "#fff";
  const paper = polarity === "dark-on-light" ? "#fff" : "#000";
  const captionHeight = options.includeHumanLabel === true ? 90 : 0;
  const extent = CANONICAL_SIZE + quietZone * 2;
  const viewBoxHeight = extent + captionHeight;
  const heightMm = widthMm * (viewBoxHeight / extent);
  const page = pageLayout(options.page, widthMm, heightMm, quietZone, extent);
  const cells = createPayloadCellLayout(encoded.symbols.length);
  const lines: string[] = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    page === undefined
      ? `<svg xmlns="http://www.w3.org/2000/svg" width="${number(widthMm)}mm" height="${number(heightMm)}mm" viewBox="${number(-quietZone)} ${number(-quietZone)} ${number(extent)} ${number(viewBoxHeight)}" role="img" aria-labelledby="title desc">`
      : `<svg xmlns="http://www.w3.org/2000/svg" width="${number(page.widthMm)}mm" height="${number(page.heightMm)}mm" viewBox="0 0 ${number(page.widthMm)} ${number(page.heightMm)}" role="img" aria-labelledby="title desc">`,
    `  <title id="title">${escapeXml(options.label ?? "OCTarget")}</title>`,
    `  <desc id="desc">Experimental OCTarget format version ${encoded.formatVersion}, ${escapeXml(encoded.profile)} profile</desc>`
  ];
  if (options.includeMetadata === true) {
    lines.push(
      `  <metadata>{"family":"OCTarget","formatVersion":${encoded.formatVersion},"status":"experimental","profile":"${encoded.profile}","ecc":"${encoded.errorCorrection}"}</metadata>`
    );
  }
  if (page !== undefined) {
    lines.push(
      `  <g id="page-target" transform="translate(${number(page.translateX)} ${number(page.translateY)}) scale(${number(page.scale)})">`
    );
  }
  if (options.includeBackground !== false) {
    lines.push(
      `  <rect id="background" x="${number(-quietZone)}" y="${number(-quietZone)}" width="${number(extent)}" height="${number(viewBoxHeight)}" fill="${paper}"/>`
    );
  }
  lines.push(`  <g id="machine-region" fill="${ink}" stroke="${ink}">`);
  lines.push('    <g id="landmarks">');
  for (const landmark of LANDMARKS) lines.push(`      ${renderLandmark(landmark)}`);
  lines.push("    </g>", '    <g id="payload-cells">');
  for (const cell of cells) {
    lines.push(`      ${renderCell(cell, encoded.symbols[cell.index] ?? 0, ink, paper)}`);
  }
  lines.push("    </g>", "  </g>");
  if (options.includeCropMarks === true) lines.push(...renderCropMarks(quietZone, ink));
  if (options.includePrintTestMarks === true) lines.push(...renderPrintMarks(ink, paper));
  if (options.includeHumanLabel === true) {
    const label = options.label ?? defaultLabel(encoded);
    const identifier = options.identifierText;
    lines.push(
      `  <g id="human-label" fill="${ink}" text-anchor="middle" font-family="sans-serif">`,
      `    <text x="500" y="1040" font-size="28">${escapeXml(label)}</text>`
    );
    if (identifier !== undefined) {
      lines.push(`    <text x="500" y="1072" font-size="20">${escapeXml(identifier)}</text>`);
    }
    lines.push("  </g>");
  }
  if (page !== undefined) lines.push("  </g>");
  lines.push("</svg>", "");
  return lines.join("\n");
}

/** Renders an encoded target into a browser-compatible SVG Blob. */
export function targetSvgBlob(encoded: EncodedTarget, options: RenderTargetSvgOptions = {}): Blob {
  return new Blob([renderTargetSvg(encoded, options)], {
    type: "image/svg+xml;charset=utf-8"
  });
}

/** Renders an encoded target as a percent-encoded SVG data URL. */
export function targetSvgDataUrl(
  encoded: EncodedTarget,
  options: RenderTargetSvgOptions = {}
): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(renderTargetSvg(encoded, options))}`;
}

function renderLandmark(landmark: LandmarkDefinition): string {
  const { x, y } = landmark.center;
  const scale = landmark.scale;
  const transform = `translate(${number(x)} ${number(y)}) rotate(${number(landmark.rotation)})`;
  switch (landmark.shape) {
    case "circle":
      return `<circle data-landmark="0" cx="${number(x)}" cy="${number(y)}" r="${number(scale / 2)}"/>`;
    case "capsule":
      return `<rect data-landmark="1" x="${number(-scale * 0.62)}" y="${number(-scale * 0.27)}" width="${number(scale * 1.24)}" height="${number(scale * 0.54)}" rx="${number(scale * 0.27)}" transform="${transform}"/>`;
    case "rounded-triangle":
      return `<path data-landmark="2" d="M 0 ${number(-scale * 0.62)} C ${number(scale * 0.1)} ${number(-scale * 0.58)} ${number(scale * 0.58)} ${number(scale * 0.35)} ${number(scale * 0.52)} ${number(scale * 0.44)} C ${number(scale * 0.46)} ${number(scale * 0.54)} ${number(-scale * 0.46)} ${number(scale * 0.54)} ${number(-scale * 0.52)} ${number(scale * 0.44)} C ${number(-scale * 0.58)} ${number(scale * 0.35)} ${number(-scale * 0.1)} ${number(-scale * 0.58)} 0 ${number(-scale * 0.62)} Z" transform="${transform}"/>`;
    case "diamond":
      return `<path data-landmark="3" d="M 0 ${number(-scale * 0.67)} L ${number(scale * 0.54)} 0 L 0 ${number(scale * 0.67)} L ${number(-scale * 0.54)} 0 Z" transform="${transform}"/>`;
    case "hexagon":
      return `<path data-landmark="4" d="M ${number(-scale * 0.5)} ${number(-scale * 0.29)} L 0 ${number(-scale * 0.58)} L ${number(scale * 0.5)} ${number(-scale * 0.29)} L ${number(scale * 0.5)} ${number(scale * 0.29)} L 0 ${number(scale * 0.58)} L ${number(-scale * 0.5)} ${number(scale * 0.29)} Z" transform="${transform}"/>`;
    case "teardrop":
      return `<path data-landmark="5" d="M 0 ${number(-scale * 0.72)} C ${number(scale * 0.15)} ${number(-scale * 0.42)} ${number(scale * 0.52)} ${number(-scale * 0.12)} ${number(scale * 0.48)} ${number(scale * 0.2)} A ${number(scale * 0.48)} ${number(scale * 0.45)} 0 1 1 ${number(-scale * 0.48)} ${number(scale * 0.2)} C ${number(-scale * 0.52)} ${number(-scale * 0.12)} ${number(-scale * 0.15)} ${number(-scale * 0.42)} 0 ${number(-scale * 0.72)} Z" transform="${transform}"/>`;
  }
}

function renderCell(
  cell: PayloadCellDefinition,
  value: number,
  ink: string,
  paper: string
): string {
  const fill = value === 1 ? ink : paper;
  const strokeWidth = value === 1 ? 0 : 2.2;
  const common = `data-cell="${cell.index}" fill="${fill}" stroke="${ink}" stroke-width="${number(strokeWidth)}"`;
  if (cell.primitive === "circle") {
    return `<circle ${common} cx="${number(cell.center.x)}" cy="${number(cell.center.y)}" r="${number(cell.size)}"/>`;
  }
  if (cell.primitive === "diamond") {
    const transform = `translate(${number(cell.center.x)} ${number(cell.center.y)}) rotate(${number(cell.rotation)})`;
    return `<path ${common} d="M 0 ${number(-cell.size)} L ${number(cell.size)} 0 L 0 ${number(cell.size)} L ${number(-cell.size)} 0 Z" transform="${transform}"/>`;
  }
  return `<rect ${common} x="${number(cell.center.x - cell.size * 1.3)}" y="${number(cell.center.y - cell.size * 0.55)}" width="${number(cell.size * 2.6)}" height="${number(cell.size * 1.1)}" rx="${number(cell.size * 0.55)}" transform="rotate(${number(cell.rotation)} ${number(cell.center.x)} ${number(cell.center.y)})"/>`;
}

function renderCropMarks(quietZone: number, ink: string): string[] {
  const outer = Math.max(10, quietZone - 8);
  return [
    `  <g id="crop-marks" fill="none" stroke="${ink}" stroke-width="1">`,
    `    <path d="M ${number(-outer)} 0 H -8 M 0 ${number(-outer)} V -8 M 1008 ${number(-outer)} V -8 M ${number(1000 + outer)} 0 H 1008 M ${number(-outer)} 1000 H -8 M 0 ${number(1000 + outer)} V 1008 M 1008 ${number(1000 + outer)} V 1008 M ${number(1000 + outer)} 1000 H 1008"/>`,
    "  </g>"
  ];
}

function renderPrintMarks(ink: string, paper: string): string[] {
  return [
    `  <g id="print-test-marks" stroke="${ink}" stroke-width="2">`,
    `    <rect x="440" y="970" width="25" height="12" fill="${ink}"/>`,
    `    <rect x="475" y="970" width="25" height="12" fill="${paper}"/>`,
    `    <path d="M 515 976 H 560" stroke-dasharray="2 3"/>`,
    "  </g>"
  ];
}

function defaultLabel(encoded: EncodedTarget): string {
  return encoded.profile === "id"
    ? `OCTarget ID ${encoded.payload.type === "id" ? encoded.payload.identifier.toString() : ""}`
    : "OCTarget compact URL";
}

function validateOptions(
  widthMm: number,
  quietZone: number,
  options: RenderTargetSvgOptions
): void {
  if (!Number.isFinite(widthMm) || widthMm <= 0 || widthMm > 5000) {
    throw new RangeError("physicalWidthMm must be greater than 0 and no more than 5000");
  }
  if (!Number.isFinite(quietZone) || quietZone < 30 || quietZone > 250) {
    throw new RangeError("quietZone must be between 30 and 250 canonical units");
  }
  if (
    options.includeHumanLabel === true &&
    options.label !== undefined &&
    options.label.length > 200
  ) {
    throw new RangeError("Human label cannot exceed 200 characters");
  }
}

function pageLayout(
  page: RenderTargetSvgOptions["page"],
  widthMm: number,
  heightMm: number,
  quietZone: number,
  extent: number
):
  | {
      readonly widthMm: number;
      readonly heightMm: number;
      readonly translateX: number;
      readonly translateY: number;
      readonly scale: number;
    }
  | undefined {
  if (page === undefined) return undefined;
  const pageWidthMm = 210;
  const pageHeightMm = 297;
  if (widthMm > pageWidthMm || heightMm > pageHeightMm) {
    throw new RangeError("The target does not fit on an A4 portrait page");
  }
  const scale = widthMm / extent;
  return {
    widthMm: pageWidthMm,
    heightMm: pageHeightMm,
    translateX: (pageWidthMm - widthMm) / 2 + quietZone * scale,
    translateY: (pageHeightMm - heightMm) / 2 + quietZone * scale,
    scale
  };
}

function number(value: number): string {
  const rounded = Math.round(value * 1000) / 1000;
  return Object.is(rounded, -0) ? "0" : String(rounded);
}

function escapeXml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}
