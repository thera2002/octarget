export type LandmarkShape =
  "circle" | "capsule" | "rounded-triangle" | "diamond" | "crescent" | "teardrop";

export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface LandmarkDefinition {
  readonly index: 0 | 1 | 2 | 3 | 4 | 5;
  readonly shape: LandmarkShape;
  readonly center: Point;
  readonly scale: number;
  readonly rotation: number;
  readonly polarity: "dark";
}

export interface PayloadCellDefinition {
  readonly index: number;
  readonly center: Point;
  readonly size: number;
  readonly primitive: "circle" | "diamond" | "capsule";
  readonly rotation: number;
}

export const CANONICAL_SIZE = 1000;
export const MAX_PAYLOAD_SYMBOLS = 729;

export const LANDMARKS: readonly LandmarkDefinition[] = Object.freeze([
  {
    index: 0,
    shape: "circle",
    center: { x: 126, y: 137 },
    scale: 74,
    rotation: 0,
    polarity: "dark"
  },
  {
    index: 1,
    shape: "capsule",
    center: { x: 798, y: 114 },
    scale: 92,
    rotation: 24,
    polarity: "dark"
  },
  {
    index: 2,
    shape: "rounded-triangle",
    center: { x: 904, y: 522 },
    scale: 86,
    rotation: 103,
    polarity: "dark"
  },
  {
    index: 3,
    shape: "diamond",
    center: { x: 719, y: 883 },
    scale: 73,
    rotation: 13,
    polarity: "dark"
  },
  {
    index: 4,
    shape: "crescent",
    center: { x: 181, y: 824 },
    scale: 96,
    rotation: -38,
    polarity: "dark"
  },
  {
    index: 5,
    shape: "teardrop",
    center: { x: 79, y: 474 },
    scale: 69,
    rotation: 71,
    polarity: "dark"
  }
]);

/**
 * Returns the v0 irregular payload field. Cells use a two-dimensional
 * low-discrepancy sequence and mixed primitives. Every prefix remains spatially
 * distributed, so profiles with different capacities use the complete region.
 * The result is stable.
 *
 * @throws {RangeError} When `count` exceeds the experimental v0 capacity.
 */
export function createPayloadCellLayout(count: number): readonly PayloadCellDefinition[] {
  if (!Number.isInteger(count) || count < 1 || count > MAX_PAYLOAD_SYMBOLS) {
    throw new RangeError(`Payload symbol count must be between 1 and ${MAX_PAYLOAD_SYMBOLS}`);
  }
  return Array.from({ length: count }, (_, index) => {
    const sequence = index + 1;
    const x = 270 + fractional(0.5 + sequence * 0.754_877_666_246_692_7) * 460;
    const y = 270 + fractional(0.5 + sequence * 0.569_840_290_998_053_2) * 460;
    return {
      index,
      center: { x, y },
      size: 6.2 + hash(sequence, 71) * 1.4,
      primitive: primitiveFor(sequence),
      rotation: Math.round(hash(sequence, 97) * 180)
    };
  });
}

function primitiveFor(index: number): PayloadCellDefinition["primitive"] {
  const choice = (index * 7 + Math.floor(index / 9)) % 3;
  return choice === 0 ? "circle" : choice === 1 ? "diamond" : "capsule";
}

function hash(value: number, salt: number): number {
  let state = (value + salt * 0x9e3779b1) >>> 0;
  state ^= state >>> 16;
  state = Math.imul(state, 0x7feb352d);
  state ^= state >>> 15;
  state = Math.imul(state, 0x846ca68b);
  state ^= state >>> 16;
  return state / 0x1_0000_0000;
}

function fractional(value: number): number {
  return value - Math.floor(value);
}
