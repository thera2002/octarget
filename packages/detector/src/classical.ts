import {
  LANDMARKS,
  createPayloadCellLayout,
  MAX_PAYLOAD_SYMBOLS,
  type LandmarkDefinition
} from "@octarget/core";
import {
  estimateHomography,
  invertHomography,
  projectPoint,
  reprojectionError,
  type Homography,
  type Point2D
} from "@octarget/geometry";
import type { ImageFrame } from "@octarget/vision";
import type {
  ClassicalDetection,
  ClassicalDetector,
  ClassicalDetectorOptions,
  LandmarkObservation
} from "./types.js";

const DEFAULT_MAXIMUM_ANALYSIS_DIMENSION = 960;
const FALLBACK_MAXIMUM_ANALYSIS_DIMENSION = 1440;
const DEFAULT_MINIMUM_COMPONENT_AREA = 18;
const DEFAULT_MINIMUM_CONFIDENCE = 0.42;
const MAX_GEOMETRY_COMPONENTS = 14;
const MINIMUM_LANDMARK_EVIDENCE = 0.68;
const MINIMUM_BULLSEYE_EVIDENCE = 0.7;
const MINIMUM_TARGET_WIDTH_FOR_PAYLOAD_VERIFICATION = 160;
const LOCAL_THRESHOLD_WINDOW = 49;
const LOCAL_THRESHOLD_OFFSET = 18;
const MAX_REFINEMENT_REGIONS = 2;
const MINIMUM_REGION_OVERLAP_RATIO = 0.15;

interface Component {
  readonly point: Point2D;
  readonly area: number;
  readonly width: number;
  readonly height: number;
  readonly axisRatio: number;
  readonly fillRatio: number;
  readonly circularity: number;
  readonly skew: number;
}

interface Hypothesis {
  readonly landmark: LandmarkDefinition;
  readonly component: Component;
  readonly anchorConfidence: number;
}

interface SourceRegion {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

interface DetectionPass {
  readonly detection: ClassicalDetection | undefined;
  readonly regions: readonly SourceRegion[];
}

/** Creates a reusable deterministic detector with immutable options. */
export function createClassicalDetector(options: ClassicalDetectorOptions = {}): ClassicalDetector {
  const normalized = normalizeOptions(options);
  return {
    detect(frame): readonly ClassicalDetection[] {
      return detectClassicalTargets(frame, normalized);
    }
  };
}

/**
 * Finds a complete, topologically-verified OCTarget constellation. The detector
 * intentionally reports no partial candidate until it has enough evidence to
 * estimate a reliable projective transform; callers can therefore pass its
 * output directly to the geometry and rectification layers.
 */
export function detectClassicalTargets(
  frame: ImageFrame,
  options: ClassicalDetectorOptions = {}
): readonly ClassicalDetection[] {
  const normalized = normalizeOptions(options);
  const dimensions = analysisDimensions(
    frame,
    normalized,
    options.maximumAnalysisDimension === undefined
  );
  let previousRegions: readonly SourceRegion[] = [];
  for (const [dimensionIndex, maximumDimension] of dimensions.entries()) {
    const isFallbackPass = dimensionIndex === dimensions.length - 1;
    if (isFallbackPass) {
      for (const [regionIndex, region] of previousRegions.entries()) {
        const cropped = cropFrame(frame, region);
        const pass = detectAtAnalysisDimension(cropped, normalized, maximumDimension);
        if (pass.detection !== undefined) {
          return [translateDetection(pass.detection, region, regionIndex + 1)];
        }
      }
    }
    const pass = detectAtAnalysisDimension(frame, normalized, maximumDimension);
    if (pass.detection !== undefined) return [pass.detection];
    previousRegions = pass.regions;
  }
  return [];
}

function analysisDimensions(
  frame: ImageFrame,
  options: Required<ClassicalDetectorOptions>,
  useDefaultFallback: boolean
): readonly number[] {
  const sourceMaximumDimension = Math.max(frame.width, frame.height);
  const dimensions = [
    Math.min(480, sourceMaximumDimension),
    Math.min(options.maximumAnalysisDimension, sourceMaximumDimension)
  ];
  const fallback = Math.min(FALLBACK_MAXIMUM_ANALYSIS_DIMENSION, sourceMaximumDimension);
  if (useDefaultFallback && fallback > options.maximumAnalysisDimension) dimensions.push(fallback);
  return [...new Set(dimensions)];
}

function detectAtAnalysisDimension(
  frame: ImageFrame,
  options: Required<ClassicalDetectorOptions>,
  maximumAnalysisDimension: number
): DetectionPass {
  const analysis = makeAnalysisImage(frame, maximumAnalysisDimension);
  const components = extractComponents(
    analysis.dark,
    analysis.width,
    analysis.height,
    options.minimumComponentArea
  )
    .filter((component) => isPlausibleLandmark(component, analysis.width, analysis.height))
    .map((component) => ({ component, topologyEvidence: bullseyeEvidence(component, analysis) }))
    .filter(({ topologyEvidence }) => topologyEvidence >= MINIMUM_BULLSEYE_EVIDENCE)
    .sort(
      (left, right) =>
        right.topologyEvidence - left.topologyEvidence || right.component.area - left.component.area
    )
    .slice(0, MAX_GEOMETRY_COMPONENTS)
    .map(({ component }) => component);

  const regions = candidateRegions(components, analysis, frame);
  if (components.length < LANDMARKS.length) return { detection: undefined, regions };
  const best = findBestConstellation(components, analysis);
  if (best === undefined || best.confidence < options.minimumConfidence) {
    return { detection: undefined, regions };
  }
  return { detection: best, regions };
}

function candidateRegions(
  components: readonly Component[],
  analysis: { readonly scale: number },
  frame: ImageFrame
): readonly SourceRegion[] {
  const regions: SourceRegion[] = [];
  for (const component of components) {
    const halfSize = (Math.max(component.width, component.height) * 14) / analysis.scale;
    const width = Math.min(frame.width, Math.max(64, Math.round(halfSize * 2)));
    const height = Math.min(frame.height, Math.max(64, Math.round(halfSize * 2)));
    const centerX = component.point.x / analysis.scale;
    const centerY = component.point.y / analysis.scale;
    const region = {
      x: Math.max(0, Math.min(frame.width - width, Math.round(centerX - width / 2))),
      y: Math.max(0, Math.min(frame.height - height, Math.round(centerY - height / 2))),
      width,
      height
    };
    if (!regions.some((existing) => regionsOverlap(existing, region))) regions.push(region);
    if (regions.length === MAX_REFINEMENT_REGIONS) break;
  }
  return regions;
}

function regionsOverlap(left: SourceRegion, right: SourceRegion): boolean {
  const overlapWidth = Math.max(
    0,
    Math.min(left.x + left.width, right.x + right.width) - Math.max(left.x, right.x)
  );
  const overlapHeight = Math.max(
    0,
    Math.min(left.y + left.height, right.y + right.height) - Math.max(left.y, right.y)
  );
  return (
    overlapWidth * overlapHeight >=
    Math.min(left.width * left.height, right.width * right.height) * MINIMUM_REGION_OVERLAP_RATIO
  );
}

function cropFrame(frame: ImageFrame, region: SourceRegion): ImageFrame {
  const channels = frame.format === "gray8" ? 1 : frame.format === "rgb8" ? 3 : 4;
  const rowStride = frame.rowStride ?? frame.width * channels;
  const data =
    frame.data instanceof Uint8ClampedArray
      ? new Uint8ClampedArray(region.width * region.height * channels)
      : new Uint8Array(region.width * region.height * channels);
  for (let row = 0; row < region.height; row += 1) {
    const sourceStart = (region.y + row) * rowStride + region.x * channels;
    const sourceEnd = sourceStart + region.width * channels;
    data.set(frame.data.subarray(sourceStart, sourceEnd), row * region.width * channels);
  }
  return { width: region.width, height: region.height, format: frame.format, data };
}

function translateDetection(
  detection: ClassicalDetection,
  region: SourceRegion,
  refinementRegionsTried: number
): ClassicalDetection {
  return {
    ...detection,
    landmarks: detection.landmarks.map((landmark) => ({
      ...landmark,
      point: { x: landmark.point.x + region.x, y: landmark.point.y + region.y }
    })),
    sourceToCanonical: translateSourceHomography(detection.sourceToCanonical, region),
    analysisScope: "candidate-region",
    refinementRegionsTried
  };
}

function translateSourceHomography(homography: Homography, region: SourceRegion): Homography {
  const [a, b, c, d, e, f, g, h, i] = homography;
  return [
    a,
    b,
    c - a * region.x - b * region.y,
    d,
    e,
    f - d * region.x - e * region.y,
    g,
    h,
    i - g * region.x - h * region.y
  ];
}

function normalizeOptions(options: ClassicalDetectorOptions): Required<ClassicalDetectorOptions> {
  const maximumAnalysisDimension =
    options.maximumAnalysisDimension ?? DEFAULT_MAXIMUM_ANALYSIS_DIMENSION;
  const minimumComponentArea = options.minimumComponentArea ?? DEFAULT_MINIMUM_COMPONENT_AREA;
  const minimumConfidence = options.minimumConfidence ?? DEFAULT_MINIMUM_CONFIDENCE;
  if (!Number.isInteger(maximumAnalysisDimension) || maximumAnalysisDimension < 64) {
    throw new RangeError("maximumAnalysisDimension must be an integer of at least 64");
  }
  if (!Number.isFinite(minimumComponentArea) || minimumComponentArea < 1) {
    throw new RangeError("minimumComponentArea must be at least 1");
  }
  if (!Number.isFinite(minimumConfidence) || minimumConfidence < 0 || minimumConfidence > 1) {
    throw new RangeError("minimumConfidence must be between 0 and 1");
  }
  return { maximumAnalysisDimension, minimumComponentArea, minimumConfidence };
}

function makeAnalysisImage(
  frame: ImageFrame,
  maximumDimension: number
): {
  readonly gray: Uint8Array;
  readonly dark: Uint8Array;
  readonly width: number;
  readonly height: number;
  readonly scale: number;
} {
  const channels = frame.format === "gray8" ? 1 : frame.format === "rgb8" ? 3 : 4;
  const rowStride = frame.rowStride ?? frame.width * channels;
  if (
    frame.width < 2 ||
    frame.height < 2 ||
    !Number.isInteger(frame.width) ||
    !Number.isInteger(frame.height) ||
    rowStride < frame.width * channels ||
    frame.data.length < (frame.height - 1) * rowStride + frame.width * channels
  ) {
    throw new RangeError("Invalid source image frame");
  }
  const scale = Math.min(1, maximumDimension / Math.max(frame.width, frame.height));
  const width = Math.max(2, Math.round(frame.width * scale));
  const height = Math.max(2, Math.round(frame.height * scale));
  const gray = new Uint8Array(width * height);
  for (let y = 0; y < height; y += 1) {
    const sourceY = Math.min(frame.height - 1, Math.floor((y + 0.5) / scale));
    for (let x = 0; x < width; x += 1) {
      const sourceX = Math.min(frame.width - 1, Math.floor((x + 0.5) / scale));
      const offset = sourceY * rowStride + sourceX * channels;
      const red = frame.data[offset] ?? 0;
      const green = frame.data[offset + Math.min(1, channels - 1)] ?? red;
      const blue = frame.data[offset + Math.min(2, channels - 1)] ?? green;
      gray[y * width + x] = Math.round(red * 0.2126 + green * 0.7152 + blue * 0.0722);
    }
  }
  return { gray, dark: adaptiveDarkMask(gray, width, height), width, height, scale };
}

/** Binarizes against a local mean so shadows and reflections do not set one global threshold. */
function adaptiveDarkMask(gray: Uint8Array, width: number, height: number): Uint8Array {
  const integralWidth = width + 1;
  const integral = new Uint32Array(integralWidth * (height + 1));
  for (let y = 1; y <= height; y += 1) {
    let rowSum = 0;
    for (let x = 1; x <= width; x += 1) {
      rowSum += gray[(y - 1) * width + x - 1] ?? 0;
      integral[y * integralWidth + x] = rowSum + (integral[(y - 1) * integralWidth + x] ?? 0);
    }
  }
  const radius = Math.floor(LOCAL_THRESHOLD_WINDOW / 2);
  const dark = new Uint8Array(gray.length);
  for (let y = 0; y < height; y += 1) {
    const top = Math.max(0, y - radius);
    const bottom = Math.min(height, y + radius + 1);
    for (let x = 0; x < width; x += 1) {
      const left = Math.max(0, x - radius);
      const right = Math.min(width, x + radius + 1);
      const sum =
        (integral[bottom * integralWidth + right] ?? 0) -
        (integral[top * integralWidth + right] ?? 0) -
        (integral[bottom * integralWidth + left] ?? 0) +
        (integral[top * integralWidth + left] ?? 0);
      const mean = sum / ((right - left) * (bottom - top));
      if ((gray[y * width + x] ?? 255) <= mean - LOCAL_THRESHOLD_OFFSET) dark[y * width + x] = 1;
    }
  }
  return dark;
}

function extractComponents(
  dark: Uint8Array,
  width: number,
  height: number,
  minimumArea: number
): readonly Component[] {
  const visited = new Uint8Array(dark.length);
  const components: Component[] = [];
  const queueX = new Int32Array(dark.length);
  const queueY = new Int32Array(dark.length);
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const start = y * width + x;
      if (visited[start] !== 0 || dark[start] === 0) continue;
      let head = 0;
      let tail = 0;
      queueX[tail] = x;
      queueY[tail] = y;
      tail += 1;
      visited[start] = 1;
      let area = 0;
      let sumX = 0;
      let sumY = 0;
      let sumXX = 0;
      let sumYY = 0;
      let sumXY = 0;
      let minX = x;
      let maxX = x;
      let minY = y;
      let maxY = y;
      let perimeter = 0;
      let touchesBorder = false;
      while (head < tail) {
        const currentX = queueX[head] ?? 0;
        const currentY = queueY[head] ?? 0;
        head += 1;
        area += 1;
        sumX += currentX;
        sumY += currentY;
        sumXX += currentX * currentX;
        sumYY += currentY * currentY;
        sumXY += currentX * currentY;
        minX = Math.min(minX, currentX);
        maxX = Math.max(maxX, currentX);
        minY = Math.min(minY, currentY);
        maxY = Math.max(maxY, currentY);
        if (currentX === 0 || currentY === 0 || currentX === width - 1 || currentY === height - 1) {
          touchesBorder = true;
        }
        for (let offsetY = -1; offsetY <= 1; offsetY += 1) {
          for (let offsetX = -1; offsetX <= 1; offsetX += 1) {
            if (offsetX === 0 && offsetY === 0) continue;
            const nextX = currentX + offsetX;
            const nextY = currentY + offsetY;
            if (nextX < 0 || nextX >= width || nextY < 0 || nextY >= height) {
              perimeter += 1;
              continue;
            }
            const next = nextY * width + nextX;
            if (dark[next] === 0) {
              if (Math.abs(offsetX) + Math.abs(offsetY) === 1) perimeter += 1;
              continue;
            }
            if (visited[next] === 0) {
              visited[next] = 1;
              queueX[tail] = nextX;
              queueY[tail] = nextY;
              tail += 1;
            }
          }
        }
      }
      if (touchesBorder || area < minimumArea) continue;
      const component = describeComponent({
        area,
        sumX,
        sumY,
        sumXX,
        sumYY,
        sumXY,
        minX,
        maxX,
        minY,
        maxY,
        perimeter
      });
      components.push(component);
    }
  }
  return components;
}

function describeComponent(values: {
  readonly area: number;
  readonly sumX: number;
  readonly sumY: number;
  readonly sumXX: number;
  readonly sumYY: number;
  readonly sumXY: number;
  readonly minX: number;
  readonly maxX: number;
  readonly minY: number;
  readonly maxY: number;
  readonly perimeter: number;
}): Component {
  const centroid = { x: values.sumX / values.area, y: values.sumY / values.area };
  const varianceX = values.sumXX / values.area - centroid.x ** 2;
  const varianceY = values.sumYY / values.area - centroid.y ** 2;
  const covariance = values.sumXY / values.area - centroid.x * centroid.y;
  const discriminant = Math.sqrt(Math.max(0, (varianceX - varianceY) ** 2 + 4 * covariance ** 2));
  const major = Math.max(1e-6, (varianceX + varianceY + discriminant) / 2);
  const minor = Math.max(1e-6, (varianceX + varianceY - discriminant) / 2);
  return {
    // The bounding-box centre stays stable for the concentric outer ring.
    point: { x: (values.minX + values.maxX) / 2, y: (values.minY + values.maxY) / 2 },
    area: values.area,
    width: values.maxX - values.minX + 1,
    height: values.maxY - values.minY + 1,
    axisRatio: Math.sqrt(major / minor),
    fillRatio: values.area / ((values.maxX - values.minX + 1) * (values.maxY - values.minY + 1)),
    circularity: (4 * Math.PI * values.area) / Math.max(1, values.perimeter ** 2),
    skew: Math.abs(varianceX - varianceY) / Math.max(1e-6, varianceX + varianceY)
  };
}

function isPlausibleLandmark(component: Component, width: number, height: number): boolean {
  const maximumArea = width * height * 0.04;
  const smallestSide = Math.min(component.width, component.height);
  return (
    component.area <= maximumArea &&
    smallestSide >= 4 &&
    component.axisRatio <= 4.8 &&
    component.fillRatio >= 0.12 &&
    component.circularity >= 0.08
  );
}

function scoreAnchorComponent(component: Component): number {
  const axis = component.axisRatio;
  const fill = component.fillRatio;
  const circularity = component.circularity;
  return average(near(axis, 1, 0.48), near(fill, 0.66, 0.4), near(circularity, 0.66, 0.46));
}

function near(value: number, expected: number, tolerance: number): number {
  return Math.max(0, 1 - Math.abs(value - expected) / tolerance);
}

function average(...values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0) / values.length;
}

function findBestConstellation(
  components: readonly Component[],
  analysis: {
    readonly gray: Uint8Array;
    readonly dark: Uint8Array;
    readonly width: number;
    readonly height: number;
    readonly scale: number;
  }
): ClassicalDetection | undefined {
  let best: ClassicalDetection | undefined;
  const selected: Component[] = [];
  const search = (start: number): void => {
    if (selected.length === LANDMARKS.length) {
      const ordered = orderPerimeter(selected);
      for (let rotation = 0; rotation < ordered.length; rotation += 1) {
        const hypotheses = LANDMARKS.map((landmark, index) => {
          const component = requiredAt(ordered, (index + rotation) % ordered.length);
          return { landmark, component, anchorConfidence: scoreAnchorComponent(component) };
        });
        const detection = evaluateConstellation(hypotheses, analysis);
        if (
          detection !== undefined &&
          (best === undefined || detection.confidence > best.confidence)
        ) {
          best = detection;
        }
      }
      return;
    }
    const remaining = LANDMARKS.length - selected.length;
    for (let index = start; index <= components.length - remaining; index += 1) {
      selected.push(requiredAt(components, index));
      search(index + 1);
      selected.pop();
    }
  };
  search(0);
  return best;
}

function orderPerimeter(components: readonly Component[]): readonly Component[] {
  const center = components.reduce(
    (total, component) => ({ x: total.x + component.point.x, y: total.y + component.point.y }),
    { x: 0, y: 0 }
  );
  const centroid = { x: center.x / components.length, y: center.y / components.length };
  const ordered = [...components].sort(
    (left, right) =>
      Math.atan2(left.point.y - centroid.y, left.point.x - centroid.x) -
      Math.atan2(right.point.y - centroid.y, right.point.x - centroid.x)
  );
  return signedArea(ordered.map(({ point }) => point)) > 0 ? ordered : ordered.reverse();
}

function evaluateConstellation(
  selected: readonly Hypothesis[],
  analysis: {
    readonly gray: Uint8Array;
    readonly dark: Uint8Array;
    readonly width: number;
    readonly height: number;
    readonly scale: number;
  }
): ClassicalDetection | undefined {
  try {
    if (!hasConsistentWinding(selected)) return undefined;
    const homography = estimateHomography(
      selected.map(({ landmark, component, anchorConfidence }) => ({
        source: component.point,
        destination: landmark.center,
        weight: 0.2 + anchorConfidence
      }))
    );
    const errors = selected.map(({ landmark, component, anchorConfidence }) =>
      reprojectionError(homography, {
        source: component.point,
        destination: landmark.center,
        weight: 0.2 + anchorConfidence
      })
    );
    const meanReprojectionError = average(...errors);
    const meanScale = average(...selected.map(({ component }) => Math.sqrt(component.area)));
    const meanAnchorConfidence = average(
      ...selected.map(({ anchorConfidence }) => anchorConfidence)
    );
    const geometryConfidence = Math.exp(-meanReprojectionError / Math.max(4, meanScale * 1.8));
    const verification = verifyVisualSignature(homography, analysis);
    if (verification.landmarkEvidence < MINIMUM_LANDMARK_EVIDENCE) {
      return undefined;
    }
    const confidence =
      meanAnchorConfidence * 0.15 + geometryConfidence * 0.45 + verification.landmarkEvidence * 0.4;
    const landmarks: LandmarkObservation[] = selected.map(
      ({ landmark, component, anchorConfidence }) => ({
        index: landmark.index,
        point: { x: component.point.x / analysis.scale, y: component.point.y / analysis.scale },
        confidence: anchorConfidence * geometryConfidence,
        scale: Math.sqrt(component.area) / analysis.scale
      })
    );
    const sourceToCanonical = scaleSourceHomography(homography, analysis.scale);
    return {
      landmarks,
      confidence,
      sourceToCanonical,
      meanReprojectionError: meanReprojectionError / analysis.scale,
      verification,
      binarization: "local-adaptive",
      analysisScope: "full-frame",
      refinementRegionsTried: 0,
      analysisScale: analysis.scale
    };
  } catch {
    return undefined;
  }
}

function verifyVisualSignature(
  sourceToCanonical: Homography,
  analysis: {
    readonly gray: Uint8Array;
    readonly dark: Uint8Array;
    readonly width: number;
    readonly height: number;
  }
): { readonly landmarkEvidence: number; readonly payloadEvidence?: number } {
  const canonicalToSource = invertHomography(sourceToCanonical);
  const projectedTargetWidth = projectedTargetWidthPixels(canonicalToSource);
  return {
    landmarkEvidence: average(
      ...LANDMARKS.map((landmark) =>
        landmarkSilhouetteEvidence(landmark, canonicalToSource, analysis)
      )
    ),
    ...(projectedTargetWidth < MINIMUM_TARGET_WIDTH_FOR_PAYLOAD_VERIFICATION
      ? {}
      : { payloadEvidence: payloadLatticeEvidence(canonicalToSource, analysis) })
  };
}

function projectedTargetWidthPixels(canonicalToSource: Homography): number {
  const topLeft = projectPoint(canonicalToSource, { x: 0, y: 0 });
  const topRight = projectPoint(canonicalToSource, { x: 1000, y: 0 });
  const bottomLeft = projectPoint(canonicalToSource, { x: 0, y: 1000 });
  const bottomRight = projectPoint(canonicalToSource, { x: 1000, y: 1000 });
  return (
    (Math.hypot(topRight.x - topLeft.x, topRight.y - topLeft.y) +
      Math.hypot(bottomRight.x - bottomLeft.x, bottomRight.y - bottomLeft.y)) /
    2
  );
}

function bullseyeEvidence(
  component: Component,
  analysis: { readonly gray: Uint8Array; readonly width: number; readonly height: number }
): number {
  const radiusX = Math.max(2, component.width / 2);
  const radiusY = Math.max(2, component.height / 2);
  const center = sampleMeanGray(component.point, radiusX * 0.16, radiusY * 0.16, analysis);
  const annulus = sampleRingMeanGray(component.point, radiusX * 0.43, radiusY * 0.43, analysis);
  const outerRing = sampleRingMeanGray(component.point, radiusX * 0.8, radiusY * 0.8, analysis);
  return average(contrastEvidence(annulus, center), contrastEvidence(annulus, outerRing));
}

function contrastEvidence(light: number, dark: number): number {
  return Math.max(0, Math.min(1, (light - dark) / 36));
}

function sampleMeanGray(
  center: Point2D,
  radiusX: number,
  radiusY: number,
  analysis: { readonly gray: Uint8Array; readonly width: number; readonly height: number }
): number {
  const offsets = [
    { x: 0, y: 0 },
    { x: -radiusX, y: 0 },
    { x: radiusX, y: 0 },
    { x: 0, y: -radiusY },
    { x: 0, y: radiusY }
  ];
  return average(
    ...offsets.map((offset) => sampleGray(analysis, center.x + offset.x, center.y + offset.y))
  );
}

function sampleRingMeanGray(
  center: Point2D,
  radiusX: number,
  radiusY: number,
  analysis: { readonly gray: Uint8Array; readonly width: number; readonly height: number }
): number {
  const samples = 12;
  let total = 0;
  for (let index = 0; index < samples; index += 1) {
    const angle = (Math.PI * 2 * index) / samples;
    total += sampleGray(
      analysis,
      center.x + Math.cos(angle) * radiusX,
      center.y + Math.sin(angle) * radiusY
    );
  }
  return total / samples;
}

function sampleGray(
  analysis: { readonly gray: Uint8Array; readonly width: number; readonly height: number },
  x: number,
  y: number
): number {
  const column = Math.round(x);
  const row = Math.round(y);
  if (column < 0 || column >= analysis.width || row < 0 || row >= analysis.height) return 255;
  return analysis.gray[row * analysis.width + column] ?? 255;
}

function landmarkSilhouetteEvidence(
  landmark: LandmarkDefinition,
  canonicalToSource: Homography,
  analysis: { readonly dark: Uint8Array; readonly width: number; readonly height: number }
): number {
  const sampleCount = 15;
  let expectedInk = 0;
  let observedInk = 0;
  let overlap = 0;
  for (let row = 0; row < sampleCount; row += 1) {
    const localY = ((row + 0.5) / sampleCount - 0.5) * landmark.scale * 1.6;
    for (let column = 0; column < sampleCount; column += 1) {
      const localX = ((column + 0.5) / sampleCount - 0.5) * landmark.scale * 1.6;
      const point = { x: landmark.center.x + localX, y: landmark.center.y + localY };
      const isInk = isInsideLandmark(landmark, localX, localY);
      const observed = sampleCanonicalDark(canonicalToSource, analysis, point);
      if (isInk) expectedInk += 1;
      if (observed) observedInk += 1;
      if (isInk && observed) overlap += 1;
    }
  }
  return overlap / Math.max(1, expectedInk + observedInk - overlap);
}

function payloadLatticeEvidence(
  canonicalToSource: Homography,
  analysis: { readonly dark: Uint8Array; readonly width: number; readonly height: number }
): number {
  const cells = createPayloadCellLayout(MAX_PAYLOAD_SYMBOLS);
  let cellsWithInk = 0;
  for (const cell of cells) {
    let hasInk = false;
    for (const offsetX of [-1, -0.5, 0, 0.5, 1]) {
      for (const offsetY of [-1, -0.5, 0, 0.5, 1]) {
        hasInk ||= sampleCanonicalDark(canonicalToSource, analysis, {
          x: cell.center.x + offsetX * cell.size,
          y: cell.center.y + offsetY * cell.size
        });
      }
    }
    if (hasInk) cellsWithInk += 1;
  }
  return cellsWithInk / cells.length;
}

function sampleCanonicalDark(
  canonicalToSource: Homography,
  analysis: { readonly dark: Uint8Array; readonly width: number; readonly height: number },
  canonicalPoint: Point2D
): boolean {
  const source = projectPoint(canonicalToSource, canonicalPoint);
  const x = Math.round(source.x);
  const y = Math.round(source.y);
  if (x < 0 || x >= analysis.width || y < 0 || y >= analysis.height) return false;
  return analysis.dark[y * analysis.width + x] === 1;
}

function isInsideLandmark(landmark: LandmarkDefinition, x: number, y: number): boolean {
  const radius = Math.hypot(x, y) / (landmark.scale / 2);
  return radius <= 1 && (radius <= 0.28 || radius >= 0.58);
}

function hasConsistentWinding(selected: readonly Hypothesis[]): boolean {
  const canonicalArea = signedArea(selected.map(({ landmark }) => landmark.center));
  const sourceArea = signedArea(selected.map(({ component }) => component.point));
  return Math.abs(canonicalArea) > 1 && Math.abs(sourceArea) > 1 && canonicalArea * sourceArea > 0;
}

function signedArea(points: readonly Point2D[]): number {
  return (
    points.reduce((twiceArea, point, index) => {
      const next = requiredAt(points, (index + 1) % points.length);
      return twiceArea + point.x * next.y - point.y * next.x;
    }, 0) / 2
  );
}

function scaleSourceHomography(
  homography: ReturnType<typeof estimateHomography>,
  scale: number
): ReturnType<typeof estimateHomography> {
  return [
    homography[0] * scale,
    homography[1] * scale,
    homography[2],
    homography[3] * scale,
    homography[4] * scale,
    homography[5],
    homography[6] * scale,
    homography[7] * scale,
    homography[8]
  ];
}

function requiredAt<T>(values: readonly T[], index: number): T {
  const value = values[index];
  if (value === undefined) throw new RangeError(`Missing value at index ${index}`);
  return value;
}
