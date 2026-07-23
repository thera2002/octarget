import {
  CANONICAL_SIZE,
  MAX_PAYLOAD_SYMBOLS,
  createPayloadCellLayout,
  type PayloadCellDefinition,
  type SampledSymbol
} from "@octarget/core";
import { normalizeRectifiedImage, percentile, toGrayscale } from "./image.js";
import type {
  GrayImage,
  RectifiedImage,
  SamplingDiagnostics,
  SamplingOptions,
  SamplingResult
} from "./types.js";

/** Samples canonical payload cells and returns calibrated binary probabilities. */
export function sampleRectifiedPayload(
  image: RectifiedImage,
  options: SamplingOptions = {}
): SamplingResult {
  const symbolCount = options.symbolCount ?? MAX_PAYLOAD_SYMBOLS;
  const cells = createPayloadCellLayout(symbolCount);
  validateSamplingOptions(options);
  const normalized =
    options.normalize === false
      ? normalizePolarity(toGrayscale(image), options.polarity ?? "dark-on-light")
      : normalizeRectifiedImage(image, options);
  const black = percentile(normalized.data, 0.025);
  const white = percentile(normalized.data, 0.975);
  const contrast = Math.max(0, (white - black) / 255);
  const scaleX = (normalized.width - 1) / CANONICAL_SIZE;
  const scaleY = (normalized.height - 1) / CANONICAL_SIZE;
  const radiusScale = Math.min(scaleX, scaleY);
  const alignment = findPayloadAlignment(normalized, cells, radiusScale, options);
  const alignedRadiusScale = radiusScale * alignment.scale;
  const centerScale = options.centerRadiusScale ?? 0.42;
  const backgroundInnerScale = options.backgroundInnerScale ?? 1.45;
  const backgroundOuterScale = options.backgroundOuterScale ?? 2.15;
  const samples: SampledSymbol[] = [];
  let confidenceTotal = 0;
  let lowConfidenceSymbols = 0;

  for (const cell of cells) {
    const imageCenterX = (normalized.width - 1) / 2;
    const imageCenterY = (normalized.height - 1) / 2;
    const centerX =
      imageCenterX + (cell.center.x * scaleX - imageCenterX) * alignment.scale + alignment.x;
    const centerY =
      imageCenterY + (cell.center.y * scaleY - imageCenterY) * alignment.scale + alignment.y;
    const centerRadius = Math.max(0.75, cell.size * alignedRadiusScale * centerScale);
    const backgroundInner = Math.max(
      centerRadius + 0.5,
      cell.size * alignedRadiusScale * backgroundInnerScale
    );
    const backgroundOuter = Math.max(
      backgroundInner + 0.75,
      cell.size * alignedRadiusScale * backgroundOuterScale
    );
    const centerValues = collectPrimitiveCore(
      normalized,
      cell,
      centerX,
      centerY,
      alignedRadiusScale,
      centerScale
    );
    const backgroundValues = collectDisk(
      normalized,
      centerX,
      centerY,
      backgroundInner,
      backgroundOuter
    );
    const centerValue = trimmedMean(centerValues, 0.15);
    const localBackground =
      backgroundValues.length === 0 ? white : arrayPercentile(backgroundValues, 0.72);
    const usableRange = Math.max(18, localBackground - black);
    const inkness = clamp01((localBackground - centerValue) / usableRange);
    const probabilityOne = logistic((inkness - 0.46) * 10);
    const decisionStrength = Math.abs(probabilityOne - 0.5) * 2;
    const localContrast = clamp01(usableRange / 128);
    const confidence = clamp01(decisionStrength * contrast * localContrast);
    if (confidence < 0.6) lowConfidenceSymbols += 1;
    confidenceTotal += confidence;
    samples.push({
      index: cell.index,
      probabilityZero: 1 - probabilityOne,
      probabilityOne,
      confidence
    });
  }

  const diagnostics: SamplingDiagnostics = {
    globalBlackPoint: black,
    globalWhitePoint: white,
    globalContrast: contrast,
    meanConfidence: samples.length === 0 ? 0 : confidenceTotal / samples.length,
    lowConfidenceSymbols,
    payloadAlignment: { x: alignment.x, y: alignment.y, scale: alignment.scale },
    outlineContrast: alignment.outlineContrast
  };
  return { samples, normalizedImage: normalized, diagnostics };
}

interface PayloadAlignment {
  readonly x: number;
  readonly y: number;
  readonly scale: number;
  readonly outlineContrast: number;
}

/**
 * Finds a small residual translation using the outline shared by both binary
 * cell states. This is independent of encoded payload values, so it corrects
 * manual landmark localization error without making a decoding assumption.
 */
function findPayloadAlignment(
  image: GrayImage,
  cells: ReturnType<typeof createPayloadCellLayout>,
  radiusScale: number,
  options: SamplingOptions
): PayloadAlignment {
  const radius = options.alignmentSearchRadius ?? Math.max(2, Math.round(radiusScale * 10));
  if (!Number.isInteger(radius) || radius < 0 || radius > 32) {
    throw new RangeError("alignmentSearchRadius must be an integer from 0 through 32");
  }
  const baselineContrast = alignmentScore(image, cells, radiusScale, 1, 0, 0);
  const initial = searchTranslation(image, cells, radiusScale, 1, radius);
  let bestScale = 1;
  let bestScaleScore = initial.outlineContrast;
  for (let step = -4; step <= 4; step += 1) {
    const scale = 1 + step * 0.01;
    const score = alignmentScore(image, cells, radiusScale, scale, initial.x, initial.y);
    if (score > bestScaleScore) {
      bestScale = scale;
      bestScaleScore = score;
    }
  }
  const best = searchTranslation(image, cells, radiusScale, bestScale, radius);
  // A tiny score improvement is usually raster quantization, not a meaningful
  // correction. Retaining the manual homography in that case preserves exact
  // synthetic and high-resolution captures.
  return best.outlineContrast - baselineContrast >= 0.025
    ? best
    : { x: 0, y: 0, scale: 1, outlineContrast: baselineContrast };
}

function searchTranslation(
  image: GrayImage,
  cells: ReturnType<typeof createPayloadCellLayout>,
  radiusScale: number,
  scale: number,
  radius: number
): PayloadAlignment {
  let best: PayloadAlignment = { x: 0, y: 0, scale, outlineContrast: -1 };
  for (let y = -radius; y <= radius; y += 1) {
    for (let x = -radius; x <= radius; x += 1) {
      const score = alignmentScore(image, cells, radiusScale, scale, x, y);
      const magnitude = Math.abs(x) + Math.abs(y);
      const bestMagnitude = Math.abs(best.x) + Math.abs(best.y);
      if (
        score > best.outlineContrast + 1e-9 ||
        (Math.abs(score - best.outlineContrast) <= 1e-9 && magnitude < bestMagnitude)
      ) {
        best = { x, y, scale, outlineContrast: score };
      }
    }
  }
  return best;
}

function alignmentScore(
  image: GrayImage,
  cells: ReturnType<typeof createPayloadCellLayout>,
  radiusScale: number,
  scale: number,
  offsetX: number,
  offsetY: number
): number {
  let totalDarkness = 0;
  let count = 0;
  const imageCenterX = (image.width - 1) / 2;
  const imageCenterY = (image.height - 1) / 2;
  for (const cell of cells) {
    const baseX = cell.center.x * ((image.width - 1) / CANONICAL_SIZE);
    const baseY = cell.center.y * ((image.height - 1) / CANONICAL_SIZE);
    for (const point of outlinePoints(cell)) {
      const x =
        imageCenterX + (baseX - imageCenterX) * scale + point.x * radiusScale * scale + offsetX;
      const y =
        imageCenterY + (baseY - imageCenterY) * scale + point.y * radiusScale * scale + offsetY;
      totalDarkness += 1 - sampleBilinear(image, x, y) / 255;
      count += 1;
    }
  }
  return count === 0 ? 0 : totalDarkness / count;
}

function collectPrimitiveCore(
  image: GrayImage,
  cell: PayloadCellDefinition,
  centerX: number,
  centerY: number,
  radiusScale: number,
  coreScale: number
): number[] {
  const values: number[] = [];
  const extent = Math.max(1, Math.ceil(cell.size * radiusScale * coreScale));
  const rotation = (cell.rotation * Math.PI) / 180;
  const cosine = Math.cos(rotation);
  const sine = Math.sin(rotation);
  for (let y = -extent; y <= extent; y += 1) {
    for (let x = -extent; x <= extent; x += 1) {
      const localX = (x * cosine + y * sine) / radiusScale;
      const localY = (-x * sine + y * cosine) / radiusScale;
      if (insidePrimitive(cell.primitive, localX, localY, cell.size * coreScale)) {
        values.push(sampleBilinear(image, centerX + x, centerY + y));
      }
    }
  }
  return values;
}

function outlinePoints(
  cell: PayloadCellDefinition
): readonly { readonly x: number; readonly y: number }[] {
  const radius = cell.size * 0.84;
  const angle = (cell.rotation * Math.PI) / 180;
  const cosine = Math.cos(angle);
  const sine = Math.sin(angle);
  const local =
    cell.primitive === "capsule"
      ? [
          { x: cell.size * 1.08, y: 0 },
          { x: -cell.size * 1.08, y: 0 },
          { x: cell.size * 0.68, y: cell.size * 0.43 },
          { x: cell.size * 0.68, y: -cell.size * 0.43 },
          { x: -cell.size * 0.68, y: cell.size * 0.43 },
          { x: -cell.size * 0.68, y: -cell.size * 0.43 }
        ]
      : Array.from({ length: 8 }, (_, index) => {
          const theta = (index * Math.PI) / 4;
          const factor =
            cell.primitive === "diamond"
              ? 1 / (Math.abs(Math.cos(theta)) + Math.abs(Math.sin(theta)))
              : 1;
          return { x: Math.cos(theta) * radius * factor, y: Math.sin(theta) * radius * factor };
        });
  return local.map((point) => ({
    x: point.x * cosine - point.y * sine,
    y: point.x * sine + point.y * cosine
  }));
}

function insidePrimitive(
  primitive: PayloadCellDefinition["primitive"],
  x: number,
  y: number,
  size: number
): boolean {
  if (size <= 0) return false;
  if (primitive === "circle") return x * x + y * y <= size * size;
  if (primitive === "diamond") return Math.abs(x) + Math.abs(y) <= size;
  const halfHeight = size * 0.55;
  const straightHalfWidth = size * 0.75;
  const horizontalDistance = Math.max(0, Math.abs(x) - straightHalfWidth);
  return horizontalDistance * horizontalDistance + y * y <= halfHeight * halfHeight;
}

function sampleBilinear(image: GrayImage, x: number, y: number): number {
  if (x < 0 || y < 0 || x > image.width - 1 || y > image.height - 1) return 255;
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = Math.min(image.width - 1, x0 + 1);
  const y1 = Math.min(image.height - 1, y0 + 1);
  const horizontal = x - x0;
  const vertical = y - y0;
  const topLeft = image.data[y0 * image.width + x0] ?? 255;
  const topRight = image.data[y0 * image.width + x1] ?? 255;
  const bottomLeft = image.data[y1 * image.width + x0] ?? 255;
  const bottomRight = image.data[y1 * image.width + x1] ?? 255;
  const top = topLeft + (topRight - topLeft) * horizontal;
  const bottom = bottomLeft + (bottomRight - bottomLeft) * horizontal;
  return top + (bottom - top) * vertical;
}

function collectDisk(
  image: GrayImage,
  centerX: number,
  centerY: number,
  innerRadius: number,
  outerRadius: number
): number[] {
  const values: number[] = [];
  const innerSquared = innerRadius * innerRadius;
  const outerSquared = outerRadius * outerRadius;
  const x0 = Math.max(0, Math.floor(centerX - outerRadius));
  const y0 = Math.max(0, Math.floor(centerY - outerRadius));
  const x1 = Math.min(image.width - 1, Math.ceil(centerX + outerRadius));
  const y1 = Math.min(image.height - 1, Math.ceil(centerY + outerRadius));
  for (let y = y0; y <= y1; y += 1) {
    for (let x = x0; x <= x1; x += 1) {
      const dx = x + 0.5 - centerX;
      const dy = y + 0.5 - centerY;
      const squared = dx * dx + dy * dy;
      if (squared >= innerSquared && squared <= outerSquared) {
        values.push(image.data[y * image.width + x] ?? 0);
      }
    }
  }
  return values;
}

function trimmedMean(values: readonly number[], trimFraction: number): number {
  if (values.length === 0) return 255;
  const sorted = [...values].sort((left, right) => left - right);
  const trim = Math.min(
    Math.floor(sorted.length * trimFraction),
    Math.floor((sorted.length - 1) / 2)
  );
  let sum = 0;
  for (let index = trim; index < sorted.length - trim; index += 1) {
    sum += sorted[index] ?? 0;
  }
  return sum / (sorted.length - trim * 2);
}

function arrayPercentile(values: readonly number[], fraction: number): number {
  const sorted = [...values].sort((left, right) => left - right);
  return sorted[Math.floor((sorted.length - 1) * fraction)] ?? 255;
}

function normalizePolarity(
  image: GrayImage,
  polarity: NonNullable<SamplingOptions["polarity"]>
): GrayImage {
  return polarity === "dark-on-light"
    ? image
    : {
        ...image,
        data: Uint8Array.from(image.data, (value) => 255 - value)
      };
}

function validateSamplingOptions(options: SamplingOptions): void {
  const center = options.centerRadiusScale ?? 0.42;
  const inner = options.backgroundInnerScale ?? 1.45;
  const outer = options.backgroundOuterScale ?? 2.15;
  if (
    !Number.isFinite(center) ||
    !Number.isFinite(inner) ||
    !Number.isFinite(outer) ||
    center <= 0 ||
    inner <= center ||
    outer <= inner
  ) {
    throw new RangeError("Sampling radii must satisfy 0 < center < background inner < outer");
  }
}

function logistic(value: number): number {
  return 1 / (1 + Math.exp(-value));
}

function clamp01(value: number): number {
  return Math.max(0, Math.min(1, value));
}
