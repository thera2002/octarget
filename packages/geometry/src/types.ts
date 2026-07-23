export interface Point2D {
  readonly x: number;
  readonly y: number;
}

export interface Correspondence {
  readonly source: Point2D;
  readonly destination: Point2D;
  readonly weight?: number;
}

/** Row-major 3 × 3 projective transform. */
export type Homography = readonly [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number
];

export interface HomographyEstimate {
  readonly homography: Homography;
  readonly inlierIndices: readonly number[];
  readonly meanReprojectionError: number;
  readonly maximumReprojectionError: number;
}

export interface RansacOptions {
  readonly iterations?: number;
  readonly reprojectionThreshold?: number;
  readonly minimumInliers?: number;
  readonly seed?: number;
}
