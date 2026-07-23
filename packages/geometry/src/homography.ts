import type {
  Correspondence,
  Homography,
  HomographyEstimate,
  Point2D,
  RansacOptions
} from "./types.js";

const EPSILON = 1e-10;

/**
 * Estimates a normalized weighted least-squares homography from four or more
 * point correspondences.
 */
export function estimateHomography(correspondences: readonly Correspondence[]): Homography {
  validateCorrespondences(correspondences);
  const sourceNormalization = normalizePoints(correspondences.map(({ source }) => source));
  const destinationNormalization = normalizePoints(
    correspondences.map(({ destination }) => destination)
  );
  const normal = Array.from({ length: 8 }, () => Array<number>(8).fill(0));
  const right = Array<number>(8).fill(0);

  for (let index = 0; index < correspondences.length; index += 1) {
    const source = sourceNormalization.points[index];
    const destination = destinationNormalization.points[index];
    const weight = correspondences[index]?.weight ?? 1;
    if (source === undefined || destination === undefined) continue;
    addNormalEquation(
      normal,
      right,
      [source.x, source.y, 1, 0, 0, 0, -destination.x * source.x, -destination.x * source.y],
      destination.x,
      weight
    );
    addNormalEquation(
      normal,
      right,
      [0, 0, 0, source.x, source.y, 1, -destination.y * source.x, -destination.y * source.y],
      destination.y,
      weight
    );
  }

  const parameters = solveLinearSystem(normal, right);
  const normalized: Homography = [
    parameters[0] ?? 0,
    parameters[1] ?? 0,
    parameters[2] ?? 0,
    parameters[3] ?? 0,
    parameters[4] ?? 0,
    parameters[5] ?? 0,
    parameters[6] ?? 0,
    parameters[7] ?? 0,
    1
  ];
  return normalizeHomography(
    multiplyHomographies(
      destinationNormalization.inverse,
      multiplyHomographies(normalized, sourceNormalization.transform)
    )
  );
}

/** Applies a projective transform and rejects points at infinity. */
export function projectPoint(homography: Homography, point: Point2D): Point2D {
  const denominator = homography[6] * point.x + homography[7] * point.y + homography[8];
  if (!Number.isFinite(denominator) || Math.abs(denominator) < EPSILON) {
    throw new RangeError("Projective point lies at infinity");
  }
  return {
    x: (homography[0] * point.x + homography[1] * point.y + homography[2]) / denominator,
    y: (homography[3] * point.x + homography[4] * point.y + homography[5]) / denominator
  };
}

/** Returns the inverse projective transform. */
export function invertHomography(homography: Homography): Homography {
  const [a, b, c, d, e, f, g, h, i] = homography;
  const determinant = a * (e * i - f * h) - b * (d * i - f * g) + c * (d * h - e * g);
  if (!Number.isFinite(determinant) || Math.abs(determinant) < EPSILON) {
    throw new RangeError("Homography is singular");
  }
  return normalizeHomography([
    e * i - f * h,
    c * h - b * i,
    b * f - c * e,
    f * g - d * i,
    a * i - c * g,
    c * d - a * f,
    d * h - e * g,
    b * g - a * h,
    a * e - b * d
  ]);
}

/** Computes Euclidean forward reprojection error in destination pixels. */
export function reprojectionError(homography: Homography, correspondence: Correspondence): number {
  const projected = projectPoint(homography, correspondence.source);
  return Math.hypot(
    projected.x - correspondence.destination.x,
    projected.y - correspondence.destination.y
  );
}

/**
 * Robustly estimates a homography with deterministic RANSAC and refits it over
 * all inliers using weighted least squares.
 */
export function estimateHomographyRansac(
  correspondences: readonly Correspondence[],
  options: RansacOptions = {}
): HomographyEstimate {
  validateCorrespondences(correspondences);
  const iterations = integerOption(options.iterations ?? 256, "iterations", 1);
  const threshold = positiveOption(options.reprojectionThreshold ?? 3, "reprojectionThreshold");
  const minimumInliers = integerOption(options.minimumInliers ?? 4, "minimumInliers", 4);
  let state = (options.seed ?? 0x4f4354) >>> 0;
  let bestIndices: number[] = [];
  let bestError = Number.POSITIVE_INFINITY;

  for (let iteration = 0; iteration < iterations; iteration += 1) {
    const sample = new Set<number>();
    while (sample.size < 4) {
      state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
      sample.add(state % correspondences.length);
    }
    try {
      const hypothesis = estimateHomography(
        [...sample].map((index) => requiredAt(correspondences, index))
      );
      const inliers: number[] = [];
      let totalError = 0;
      for (let index = 0; index < correspondences.length; index += 1) {
        const error = reprojectionError(hypothesis, requiredAt(correspondences, index));
        if (error <= threshold) {
          inliers.push(index);
          totalError += error;
        }
      }
      if (
        inliers.length > bestIndices.length ||
        (inliers.length === bestIndices.length && totalError < bestError)
      ) {
        bestIndices = inliers;
        bestError = totalError;
      }
    } catch {
      // Degenerate random samples are expected and do not invalidate RANSAC.
    }
  }
  if (bestIndices.length < minimumInliers) {
    throw new RangeError(`RANSAC found ${bestIndices.length} inliers; ${minimumInliers} required`);
  }
  const homography = estimateHomography(
    bestIndices.map((index) => requiredAt(correspondences, index))
  );
  const errors = bestIndices.map((index) =>
    reprojectionError(homography, requiredAt(correspondences, index))
  );
  return {
    homography,
    inlierIndices: bestIndices,
    meanReprojectionError: errors.reduce((total, error) => total + error, 0) / errors.length,
    maximumReprojectionError: Math.max(...errors)
  };
}

/** Returns true when four ordered corners form a finite convex quadrilateral. */
export function isConvexQuadrilateral(points: readonly Point2D[]): boolean {
  if (points.length !== 4 || points.some((point) => !isFinitePoint(point))) return false;
  const signs: number[] = [];
  for (let index = 0; index < 4; index += 1) {
    const a = requiredAt(points, index);
    const b = requiredAt(points, (index + 1) % 4);
    const c = requiredAt(points, (index + 2) % 4);
    const cross = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (Math.abs(cross) < EPSILON) return false;
    signs.push(Math.sign(cross));
  }
  return signs.every((sign) => sign === signs[0]) && Math.abs(polygonArea(points)) > 1;
}

/** Signed polygon area for points in traversal order. */
export function polygonArea(points: readonly Point2D[]): number {
  let twiceArea = 0;
  for (let index = 0; index < points.length; index += 1) {
    const current = requiredAt(points, index);
    const next = requiredAt(points, (index + 1) % points.length);
    twiceArea += current.x * next.y - current.y * next.x;
  }
  return twiceArea / 2;
}

function normalizePoints(points: readonly Point2D[]): {
  points: readonly Point2D[];
  transform: Homography;
  inverse: Homography;
} {
  const sum = points.reduce((sum, point) => ({ x: sum.x + point.x, y: sum.y + point.y }), {
    x: 0,
    y: 0
  });
  const center = { x: sum.x / points.length, y: sum.y / points.length };
  const meanDistance =
    points.reduce((sum, point) => sum + Math.hypot(point.x - center.x, point.y - center.y), 0) /
    points.length;
  if (meanDistance < EPSILON) throw new RangeError("Point set is degenerate");
  const scale = Math.SQRT2 / meanDistance;
  const transform: Homography = [scale, 0, -scale * center.x, 0, scale, -scale * center.y, 0, 0, 1];
  return {
    points: points.map((point) => projectPoint(transform, point)),
    transform,
    inverse: invertHomography(transform)
  };
}

function addNormalEquation(
  matrix: number[][],
  right: number[],
  row: readonly number[],
  value: number,
  weight: number
): void {
  for (let column = 0; column < 8; column += 1) {
    right[column] = (right[column] ?? 0) + (row[column] ?? 0) * value * weight;
    for (let other = 0; other < 8; other += 1) {
      const matrixRow = matrix[column];
      if (matrixRow !== undefined) {
        matrixRow[other] =
          (matrixRow[other] ?? 0) + (row[column] ?? 0) * (row[other] ?? 0) * weight;
      }
    }
  }
}

function solveLinearSystem(matrix: number[][], right: number[]): number[] {
  const size = right.length;
  const augmented = matrix.map((row, index) => [...row, right[index] ?? 0]);
  for (let column = 0; column < size; column += 1) {
    let pivot = column;
    for (let row = column + 1; row < size; row += 1) {
      if (Math.abs(augmented[row]?.[column] ?? 0) > Math.abs(augmented[pivot]?.[column] ?? 0)) {
        pivot = row;
      }
    }
    if (Math.abs(augmented[pivot]?.[column] ?? 0) < EPSILON) {
      throw new RangeError("Point configuration cannot define a homography");
    }
    [augmented[column], augmented[pivot]] = [
      requiredAt(augmented, pivot),
      requiredAt(augmented, column)
    ];
    const pivotRow = requiredAt(augmented, column);
    const divisor = pivotRow[column] ?? 1;
    for (let index = column; index <= size; index += 1) {
      pivotRow[index] = (pivotRow[index] ?? 0) / divisor;
    }
    for (let row = 0; row < size; row += 1) {
      if (row === column) continue;
      const target = requiredAt(augmented, row);
      const factor = target[column] ?? 0;
      for (let index = column; index <= size; index += 1) {
        target[index] = (target[index] ?? 0) - factor * (pivotRow[index] ?? 0);
      }
    }
  }
  return augmented.map((row) => row[size] ?? 0);
}

function multiplyHomographies(left: Homography, right: Homography): Homography {
  const output = Array<number>(9).fill(0);
  for (let row = 0; row < 3; row += 1) {
    for (let column = 0; column < 3; column += 1) {
      for (let inner = 0; inner < 3; inner += 1) {
        const index = row * 3 + column;
        output[index] =
          (output[index] ?? 0) + (left[row * 3 + inner] ?? 0) * (right[inner * 3 + column] ?? 0);
      }
    }
  }
  return output as unknown as Homography;
}

function normalizeHomography(values: Homography): Homography {
  const divisor = values[8];
  if (!Number.isFinite(divisor) || Math.abs(divisor) < EPSILON) {
    throw new RangeError("Homography has an invalid scale");
  }
  return values.map((value) => value / divisor) as unknown as Homography;
}

function validateCorrespondences(correspondences: readonly Correspondence[]): void {
  if (correspondences.length < 4) {
    throw new RangeError("At least four correspondences are required");
  }
  for (const correspondence of correspondences) {
    if (
      !isFinitePoint(correspondence.source) ||
      !isFinitePoint(correspondence.destination) ||
      (correspondence.weight !== undefined &&
        (!Number.isFinite(correspondence.weight) || correspondence.weight <= 0))
    ) {
      throw new RangeError("Correspondences must contain finite points and positive weights");
    }
  }
}

function isFinitePoint(point: Point2D): boolean {
  return Number.isFinite(point.x) && Number.isFinite(point.y);
}

function integerOption(value: number, name: string, minimum: number): number {
  if (!Number.isInteger(value) || value < minimum) {
    throw new RangeError(`${name} must be an integer of at least ${minimum}`);
  }
  return value;
}

function positiveOption(value: number, name: string): number {
  if (!Number.isFinite(value) || value <= 0) {
    throw new RangeError(`${name} must be greater than zero`);
  }
  return value;
}

function requiredAt<T>(values: readonly T[], index: number): T {
  const value = values[index];
  if (value === undefined) throw new RangeError(`Missing value at index ${index}`);
  return value;
}
