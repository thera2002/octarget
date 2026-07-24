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
  const dimensions = analysisDimensions(frame, normalized, options.maximumAnalysisDimension === undefined);
  for (const maximumDimension of dimensions) {
    const detection = detectAtAnalysisDimension(frame, normalized, maximumDimension);
    if (detection !== undefined) return [detection];
  }
  return [];
}

function analysisDimensions(
  frame: ImageFrame,
  options: Required<ClassicalDetectorOptions>,
  useDefaultFallback: boolean
): readonly number[] {
  const dimensions = [options.maximumAnalysisDimension];
  const sourceMaximumDimension = Math.max(frame.width, frame.height);
  const fallback = Math.min(FALLBACK_MAXIMUM_ANALYSIS_DIMENSION, sourceMaximumDimension);
  if (useDefaultFallback && fallback > options.maximumAnalysisDimension) dimensions.push(fallback);
  return dimensions;
}

function detectAtAnalysisDimension(
  frame: ImageFrame,
  options: Required<ClassicalDetectorOptions>,
  maximumAnalysisDimension: number
): ClassicalDetection | undefined {
  const analysis = makeAnalysisImage(frame, maximumAnalysisDimension);
  const threshold = otsuThreshold(analysis.gray);
  const components = extractComponents(
    analysis.gray,
    analysis.width,
    analysis.height,
    threshold,
    options.minimumComponentArea
  )
    .filter((component) => isPlausibleLandmark(component, analysis.width, analysis.height))
    .map((component) => ({ component, topologyEvidence: bullseyeEvidence(component, analysis, threshold) }))
    .filter(({ topologyEvidence }) => topologyEvidence >= MINIMUM_BULLSEYE_EVIDENCE)
    .sort((left, right) => right.topologyEvidence - left.topologyEvidence || right.component.area - left.component.area)
    .slice(0, MAX_GEOMETRY_COMPONENTS)
    .map(({ component }) => component);

  if (components.length < LANDMARKS.length) return undefined;
  const best = findBestConstellation(components, analysis, threshold);
  if (best === undefined || best.confidence < options.minimumConfidence) return undefined;
  return best;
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
  return { gray, width, height, scale };
}

function otsuThreshold(gray: Uint8Array): number {
  const histogram = new Uint32Array(256);
  for (const value of gray) histogram[value] = (histogram[value] ?? 0) + 1;
  const total = gray.length;
  let weightedSum = 0;
  for (let index = 0; index < histogram.length; index += 1)
    weightedSum += index * (histogram[index] ?? 0);
  let backgroundCount = 0;
  let backgroundSum = 0;
  let bestVariance = -1;
  let threshold = 127;
  for (let index = 0; index < histogram.length; index += 1) {
    backgroundCount += histogram[index] ?? 0;
    if (backgroundCount === 0) continue;
    const foregroundCount = total - backgroundCount;
    if (foregroundCount === 0) break;
    backgroundSum += index * (histogram[index] ?? 0);
    const backgroundMean = backgroundSum / backgroundCount;
    const foregroundMean = (weightedSum - backgroundSum) / foregroundCount;
    const variance = backgroundCount * foregroundCount * (backgroundMean - foregroundMean) ** 2;
    if (variance > bestVariance) {
      bestVariance = variance;
      threshold = index;
    }
  }
  return Math.max(24, Math.min(220, threshold));
}

function extractComponents(
  gray: Uint8Array,
  width: number,
  height: number,
  threshold: number,
  minimumArea: number
): readonly Component[] {
  const visited = new Uint8Array(gray.length);
  const components: Component[] = [];
  const queueX = new Int32Array(gray.length);
  const queueY = new Int32Array(gray.length);
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const start = y * width + x;
      if (visited[start] !== 0 || (gray[start] ?? 255) > threshold) continue;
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
            if ((gray[next] ?? 255) > threshold) {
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
    readonly width: number;
    readonly height: number;
    readonly scale: number;
  },
  threshold: number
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
        const detection = evaluateConstellation(hypotheses, analysis, threshold);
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
    readonly width: number;
    readonly height: number;
    readonly scale: number;
  },
  threshold: number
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
    const meanAnchorConfidence = average(...selected.map(({ anchorConfidence }) => anchorConfidence));
    const geometryConfidence = Math.exp(-meanReprojectionError / Math.max(4, meanScale * 1.8));
    const verification = verifyVisualSignature(homography, analysis, threshold);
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
      threshold,
      analysisScale: analysis.scale
    };
  } catch {
    return undefined;
  }
}

function verifyVisualSignature(
  sourceToCanonical: Homography,
  analysis: { readonly gray: Uint8Array; readonly width: number; readonly height: number },
  threshold: number
): { readonly landmarkEvidence: number; readonly payloadEvidence?: number } {
  const canonicalToSource = invertHomography(sourceToCanonical);
  const projectedTargetWidth = projectedTargetWidthPixels(canonicalToSource);
  return {
    landmarkEvidence: average(
      ...LANDMARKS.map((landmark) =>
        landmarkSilhouetteEvidence(landmark, canonicalToSource, analysis, threshold)
      )
    ),
    ...(projectedTargetWidth < MINIMUM_TARGET_WIDTH_FOR_PAYLOAD_VERIFICATION
      ? {}
      : { payloadEvidence: payloadLatticeEvidence(canonicalToSource, analysis, threshold) })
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
  analysis: { readonly gray: Uint8Array; readonly width: number; readonly height: number },
  threshold: number
): number {
  const radiusX = Math.max(2, component.width / 2);
  const radiusY = Math.max(2, component.height / 2);
  const centerDark = sampleDarkFraction(component.point, radiusX * 0.16, radiusY * 0.16, analysis, threshold);
  const annulusLight =
    1 - sampleRingDarkFraction(component.point, radiusX * 0.43, radiusY * 0.43, analysis, threshold);
  const outerRingDark = sampleRingDarkFraction(
    component.point,
    radiusX * 0.8,
    radiusY * 0.8,
    analysis,
    threshold
  );
  return average(centerDark, annulusLight, outerRingDark);
}

function sampleDarkFraction(
  center: Point2D,
  radiusX: number,
  radiusY: number,
  analysis: { readonly gray: Uint8Array; readonly width: number; readonly height: number },
  threshold: number
): number {
  const offsets = [
    { x: 0, y: 0 },
    { x: -radiusX, y: 0 },
    { x: radiusX, y: 0 },
    { x: 0, y: -radiusY },
    { x: 0, y: radiusY }
  ];
  return average(
    ...offsets.map((offset) =>
      isDark(analysis, center.x + offset.x, center.y + offset.y, threshold) ? 1 : 0
    )
  );
}

function sampleRingDarkFraction(
  center: Point2D,
  radiusX: number,
  radiusY: number,
  analysis: { readonly gray: Uint8Array; readonly width: number; readonly height: number },
  threshold: number
): number {
  const samples = 12;
  let dark = 0;
  for (let index = 0; index < samples; index += 1) {
    const angle = (Math.PI * 2 * index) / samples;
    if (
      isDark(
        analysis,
        center.x + Math.cos(angle) * radiusX,
        center.y + Math.sin(angle) * radiusY,
        threshold
      )
    ) {
      dark += 1;
    }
  }
  return dark / samples;
}

function isDark(
  analysis: { readonly gray: Uint8Array; readonly width: number; readonly height: number },
  x: number,
  y: number,
  threshold: number
): boolean {
  const column = Math.round(x);
  const row = Math.round(y);
  return (
    column >= 0 &&
    column < analysis.width &&
    row >= 0 &&
    row < analysis.height &&
    (analysis.gray[row * analysis.width + column] ?? 255) <= threshold
  );
}

function landmarkSilhouetteEvidence(
  landmark: LandmarkDefinition,
  canonicalToSource: Homography,
  analysis: { readonly gray: Uint8Array; readonly width: number; readonly height: number },
  threshold: number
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
      const observed = sampleCanonicalGray(canonicalToSource, analysis, point) <= threshold;
      if (isInk) expectedInk += 1;
      if (observed) observedInk += 1;
      if (isInk && observed) overlap += 1;
    }
  }
  return overlap / Math.max(1, expectedInk + observedInk - overlap);
}

function payloadLatticeEvidence(
  canonicalToSource: Homography,
  analysis: { readonly gray: Uint8Array; readonly width: number; readonly height: number },
  threshold: number
): number {
  const cells = createPayloadCellLayout(MAX_PAYLOAD_SYMBOLS);
  let cellsWithInk = 0;
  for (const cell of cells) {
    let darkest = 255;
    for (const offsetX of [-1, -0.5, 0, 0.5, 1]) {
      for (const offsetY of [-1, -0.5, 0, 0.5, 1]) {
        darkest = Math.min(
          darkest,
          sampleCanonicalGray(canonicalToSource, analysis, {
            x: cell.center.x + offsetX * cell.size,
            y: cell.center.y + offsetY * cell.size
          })
        );
      }
    }
    if (darkest <= threshold) cellsWithInk += 1;
  }
  return cellsWithInk / cells.length;
}

function sampleCanonicalGray(
  canonicalToSource: Homography,
  analysis: { readonly gray: Uint8Array; readonly width: number; readonly height: number },
  canonicalPoint: Point2D
): number {
  const source = projectPoint(canonicalToSource, canonicalPoint);
  const x = Math.round(source.x);
  const y = Math.round(source.y);
  if (x < 0 || x >= analysis.width || y < 0 || y >= analysis.height) return 255;
  return analysis.gray[y * analysis.width + x] ?? 255;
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
