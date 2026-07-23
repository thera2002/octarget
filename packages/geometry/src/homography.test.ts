import { describe, expect, it } from "vitest";
import {
  estimateHomography,
  estimateHomographyRansac,
  invertHomography,
  isConvexQuadrilateral,
  projectPoint
} from "./index.js";
import type { Correspondence, Homography, Point2D } from "./types.js";

const TRANSFORM: Homography = [1.2, 0.18, 75, -0.08, 0.92, 42, 0.0007, -0.0003, 1];

describe("projective geometry", () => {
  it("recovers a known homography from exact points", () => {
    const points: Point2D[] = [
      { x: 0, y: 0 },
      { x: 1000, y: 0 },
      { x: 1000, y: 1000 },
      { x: 0, y: 1000 },
      { x: 500, y: 200 },
      { x: 300, y: 700 }
    ];
    const estimated = estimateHomography(
      points.map((source) => ({ source, destination: projectPoint(TRANSFORM, source) }))
    );
    for (const point of points) {
      const expected = projectPoint(TRANSFORM, point);
      const actual = projectPoint(estimated, point);
      expect(Math.hypot(actual.x - expected.x, actual.y - expected.y)).toBeLessThan(1e-7);
    }
  });

  it("inverts a homography", () => {
    const inverse = invertHomography(TRANSFORM);
    const point = { x: 283, y: 619 };
    const restored = projectPoint(inverse, projectPoint(TRANSFORM, point));
    expect(restored.x).toBeCloseTo(point.x, 8);
    expect(restored.y).toBeCloseTo(point.y, 8);
  });

  it("rejects outliers with deterministic RANSAC", () => {
    const correspondences: Correspondence[] = Array.from({ length: 12 }, (_, index) => {
      const source = { x: (index * 173) % 900, y: (index * 311) % 850 };
      const destination = projectPoint(TRANSFORM, source);
      return {
        source,
        destination: {
          x: destination.x + ((index % 3) - 1) * 0.15,
          y: destination.y + ((index % 2) - 0.5) * 0.12
        }
      };
    });
    correspondences.push(
      { source: { x: 50, y: 50 }, destination: { x: 900, y: 20 } },
      { source: { x: 850, y: 900 }, destination: { x: 30, y: 700 } }
    );
    const result = estimateHomographyRansac(correspondences, {
      seed: 42,
      iterations: 400,
      reprojectionThreshold: 1,
      minimumInliers: 10
    });
    expect(result.inlierIndices).toHaveLength(12);
    expect(result.meanReprojectionError).toBeLessThan(0.3);
  });

  it("validates ordered convex corners", () => {
    expect(
      isConvexQuadrilateral([
        { x: 10, y: 10 },
        { x: 100, y: 20 },
        { x: 90, y: 100 },
        { x: 20, y: 90 }
      ])
    ).toBe(true);
    expect(
      isConvexQuadrilateral([
        { x: 10, y: 10 },
        { x: 90, y: 100 },
        { x: 100, y: 20 },
        { x: 20, y: 90 }
      ])
    ).toBe(false);
  });
});
