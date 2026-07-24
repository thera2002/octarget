export interface Point {
  readonly x: number;
  readonly y: number;
}

export interface LandmarkDefinition {
  readonly index: 0 | 1 | 2 | 3 | 4 | 5;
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
/** Fixed 72-bit long-range v3 reference. */
export const MAX_PAYLOAD_SYMBOLS = 72;
const REFERENCE_COLUMNS = 9;
const REFERENCE_ORIGIN_X = 248;
const REFERENCE_ORIGIN_Y = 276;
const REFERENCE_PITCH = 56;

export const LANDMARKS: readonly LandmarkDefinition[] = Object.freeze([
  {
    index: 0,
    center: { x: 126, y: 137 },
    scale: 112,
    rotation: 0,
    polarity: "dark"
  },
  {
    index: 1,
    center: { x: 798, y: 114 },
    scale: 112,
    rotation: 0,
    polarity: "dark"
  },
  {
    index: 2,
    center: { x: 904, y: 522 },
    scale: 112,
    rotation: 0,
    polarity: "dark"
  },
  {
    index: 3,
    center: { x: 719, y: 883 },
    scale: 112,
    rotation: 0,
    polarity: "dark"
  },
  {
    index: 4,
    center: { x: 181, y: 824 },
    scale: 112,
    rotation: 0,
    polarity: "dark"
  },
  {
    index: 5,
    center: { x: 79, y: 474 },
    scale: 112,
    rotation: 0,
    polarity: "dark"
  }
]);

/** Returns the fixed, interleaved v3 long-range reference-cell layout. */
export function createPayloadCellLayout(
  count: number = MAX_PAYLOAD_SYMBOLS
): readonly PayloadCellDefinition[] {
  if (count !== MAX_PAYLOAD_SYMBOLS) {
    throw new RangeError(`OCTarget v3 requires exactly ${MAX_PAYLOAD_SYMBOLS} reference symbols`);
  }
  return Array.from({ length: MAX_PAYLOAD_SYMBOLS }, (_, index) => {
    const physical = (index * 37 + 11) % MAX_PAYLOAD_SYMBOLS;
    const column = physical % REFERENCE_COLUMNS;
    const row = Math.floor(physical / REFERENCE_COLUMNS);
    return {
      index,
      center: {
        x: REFERENCE_ORIGIN_X + (column + 0.5) * REFERENCE_PITCH + jitter(index, 17),
        y: REFERENCE_ORIGIN_Y + (row + 0.5) * REFERENCE_PITCH + jitter(index, 53)
      },
      size: 21 + hash(index, 71) * 2,
      primitive: primitiveFor(index),
      rotation: Math.round(hash(index, 97) * 180)
    };
  });
}

function primitiveFor(index: number): PayloadCellDefinition["primitive"] {
  const choice = (index * 7 + Math.floor(index / 9)) % 3;
  return choice === 0 ? "circle" : choice === 1 ? "diamond" : "capsule";
}

function jitter(index: number, salt: number): number {
  return (hash(index, salt) - 0.5) * 5;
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
