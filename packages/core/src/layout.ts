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
/** Maximum symbols in the v1 reference lattice. */
const REFERENCE_COLUMNS = 20;
const REFERENCE_ROWS = 18;
const REFERENCE_ORIGIN = 220;
const REFERENCE_PITCH = 27;
export const MAX_PAYLOAD_SYMBOLS = REFERENCE_COLUMNS * REFERENCE_ROWS;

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
 * Returns the v1 reference lattice. The staggered, mixed-primitive lattice has
 * a guaranteed 27-unit pitch. Each 4 × 2 cell tile carries one Reed–Solomon
 * byte, limiting the number of damaged RS symbols under local blur or occlusion.
 *
 * @throws {RangeError} When `count` exceeds the experimental v1 capacity.
 */
export function createPayloadCellLayout(count: number): readonly PayloadCellDefinition[] {
  if (!Number.isInteger(count) || count < 1 || count > MAX_PAYLOAD_SYMBOLS) {
    throw new RangeError(`Reference symbol count must be between 1 and ${MAX_PAYLOAD_SYMBOLS}`);
  }
  return Array.from({ length: count }, (_, index) => {
    const byteIndex = Math.floor(index / 8);
    const bitIndex = index % 8;
    const tileColumn = byteIndex % 5;
    const tileRow = Math.floor(byteIndex / 5);
    const column = tileColumn * 4 + (bitIndex % 4);
    const row = tileRow * 2 + Math.floor(bitIndex / 4);
    const x = REFERENCE_ORIGIN + (column + 0.5) * REFERENCE_PITCH;
    const y = REFERENCE_ORIGIN + (row + 0.5) * REFERENCE_PITCH;
    return {
      index,
      center: { x, y },
      size: 9.6 + hash(index + 1, 71) * 0.8,
      primitive: primitiveFor(index + 1),
      rotation: Math.round(hash(index + 1, 97) * 180)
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
