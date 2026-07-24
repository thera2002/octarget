import {
  CANONICAL_SIZE,
  createPayloadCellLayout,
  type EncodedTarget,
  type PayloadCellDefinition
} from "@octarget/core";
import type { GrayImage } from "../types.js";

export interface FixtureOcclusion {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly value?: number;
}

export interface RectifiedFixtureOptions {
  readonly width?: number;
  readonly height?: number;
  readonly background?: number;
  readonly ink?: number;
  readonly contrast?: number;
  readonly noiseAmplitude?: number;
  readonly blurRadius?: number;
  readonly horizontalIllumination?: number;
  readonly verticalIllumination?: number;
  readonly seed?: number;
  readonly occlusions?: readonly FixtureOcclusion[];
}

export interface RectifiedFixture {
  readonly image: GrayImage;
  readonly symbols: Uint8Array;
  readonly metadata: {
    readonly generator: "octarget-rectified-fixture-v3";
    readonly width: number;
    readonly height: number;
    readonly seed: number;
    readonly blurRadius: number;
    readonly noiseAmplitude: number;
  };
}

/**
 * Renders a deterministic rectified raster for decoder regression tests.
 *
 * This intentionally models payload geometry only; it is not a camera-scene
 * synthesizer or a substitute for real capture benchmarks.
 */
export function renderRectifiedFixture(
  target: EncodedTarget,
  options: RectifiedFixtureOptions = {}
): RectifiedFixture {
  const width = options.width ?? 640;
  const height = options.height ?? width;
  validateDimensions(width, height);
  const background = byte(options.background ?? 245, "background");
  const ink = byte(options.ink ?? 10, "ink");
  if (ink >= background) throw new RangeError("Fixture ink must be darker than its background");
  const data = new Uint8Array(width * height);
  data.fill(background);
  const image: GrayImage = { width, height, format: "gray8", data };
  const cells = createPayloadCellLayout(target.symbols.length);
  for (const cell of cells) {
    rasterizeCell(image, cell, target.symbols[cell.index] ?? 0, ink);
  }

  applyPhotometricEffects(image, options, background);
  for (const occlusion of options.occlusions ?? []) applyOcclusion(image, occlusion);

  const blurRadius = Math.max(0, Math.round(options.blurRadius ?? 0));
  const output = blurRadius === 0 ? image : boxBlur(image, blurRadius);
  return {
    image: output,
    symbols: target.symbols.slice(),
    metadata: {
      generator: "octarget-rectified-fixture-v3",
      width,
      height,
      seed: options.seed ?? 1,
      blurRadius,
      noiseAmplitude: options.noiseAmplitude ?? 0
    }
  };
}

/**
 * Draws the payload-cell lattice for the given symbols directly onto an
 * existing canonical-scale image, in place. Useful for compositing a full
 * synthetic target (landmarks and payload) ahead of rectification, as opposed
 * to `renderRectifiedFixture`'s already-rectified, decoder-only fixtures.
 */
export function rasterizePayloadCells(image: GrayImage, symbols: Uint8Array, ink = 10): void {
  const cells = createPayloadCellLayout(symbols.length);
  for (const cell of cells) rasterizeCell(image, cell, symbols[cell.index] ?? 0, ink);
}

/** Encodes a grayscale fixture as a binary PGM (P5) byte sequence. */
export function encodePortableGraymap(image: GrayImage): Uint8Array {
  const header = new TextEncoder().encode(`P5\n${image.width} ${image.height}\n255\n`);
  const output = new Uint8Array(header.length + image.data.length);
  output.set(header);
  output.set(image.data, header.length);
  return output;
}

function rasterizeCell(
  image: GrayImage,
  cell: PayloadCellDefinition,
  symbol: number,
  ink: number
): void {
  const scaleX = (image.width - 1) / CANONICAL_SIZE;
  const scaleY = (image.height - 1) / CANONICAL_SIZE;
  const radiusX = cell.size * 1.45 * scaleX;
  const radiusY = cell.size * 1.45 * scaleY;
  const centerX = cell.center.x * scaleX;
  const centerY = cell.center.y * scaleY;
  const x0 = Math.max(0, Math.floor(centerX - radiusX));
  const y0 = Math.max(0, Math.floor(centerY - radiusY));
  const x1 = Math.min(image.width - 1, Math.ceil(centerX + radiusX));
  const y1 = Math.min(image.height - 1, Math.ceil(centerY + radiusY));
  const rotation = (cell.rotation * Math.PI) / 180;
  const cosine = Math.cos(rotation);
  const sine = Math.sin(rotation);

  for (let y = y0; y <= y1; y += 1) {
    for (let x = x0; x <= x1; x += 1) {
      const canonicalX = (x + 0.5 - centerX) / scaleX;
      const canonicalY = (y + 0.5 - centerY) / scaleY;
      const localX = canonicalX * cosine + canonicalY * sine;
      const localY = -canonicalX * sine + canonicalY * cosine;
      const outer = insidePrimitive(cell.primitive, localX, localY, cell.size);
      if (!outer) continue;
      const innerSize = Math.max(0, cell.size - 2.2);
      const inner = insidePrimitive(cell.primitive, localX, localY, innerSize);
      if (symbol === 1 || !inner) image.data[y * image.width + x] = ink;
    }
  }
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

function applyPhotometricEffects(
  image: GrayImage,
  options: RectifiedFixtureOptions,
  background: number
): void {
  const contrast = options.contrast ?? 1;
  const noise = Math.max(0, options.noiseAmplitude ?? 0);
  const horizontal = options.horizontalIllumination ?? 0;
  const vertical = options.verticalIllumination ?? 0;
  if (!Number.isFinite(contrast) || contrast <= 0 || contrast > 2) {
    throw new RangeError("Fixture contrast must be greater than 0 and no more than 2");
  }
  if (![noise, horizontal, vertical].every(Number.isFinite)) {
    throw new RangeError("Fixture degradation values must be finite");
  }
  let state = (options.seed ?? 1) >>> 0;
  for (let y = 0; y < image.height; y += 1) {
    for (let x = 0; x < image.width; x += 1) {
      state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
      const random = state / 0x1_0000_0000 - 0.5;
      const illumination =
        horizontal * (x / Math.max(1, image.width - 1) - 0.5) +
        vertical * (y / Math.max(1, image.height - 1) - 0.5);
      const index = y * image.width + x;
      const value =
        background +
        ((image.data[index] ?? background) - background) * contrast +
        illumination +
        random * noise * 2;
      image.data[index] = clampByte(value);
    }
  }
}

function applyOcclusion(image: GrayImage, occlusion: FixtureOcclusion): void {
  const value = byte(occlusion.value ?? 128, "occlusion value");
  const x0 = Math.max(0, Math.floor((occlusion.x / CANONICAL_SIZE) * image.width));
  const y0 = Math.max(0, Math.floor((occlusion.y / CANONICAL_SIZE) * image.height));
  const x1 = Math.min(
    image.width,
    Math.ceil(((occlusion.x + occlusion.width) / CANONICAL_SIZE) * image.width)
  );
  const y1 = Math.min(
    image.height,
    Math.ceil(((occlusion.y + occlusion.height) / CANONICAL_SIZE) * image.height)
  );
  for (let y = y0; y < y1; y += 1) {
    image.data.fill(value, y * image.width + x0, y * image.width + x1);
  }
}

function boxBlur(image: GrayImage, radius: number): GrayImage {
  const horizontal = new Uint8Array(image.data.length);
  const output = new Uint8Array(image.data.length);
  for (let y = 0; y < image.height; y += 1) {
    for (let x = 0; x < image.width; x += 1) {
      let sum = 0;
      let count = 0;
      for (let offset = -radius; offset <= radius; offset += 1) {
        const sampleX = x + offset;
        if (sampleX >= 0 && sampleX < image.width) {
          sum += image.data[y * image.width + sampleX] ?? 0;
          count += 1;
        }
      }
      horizontal[y * image.width + x] = Math.round(sum / count);
    }
  }
  for (let y = 0; y < image.height; y += 1) {
    for (let x = 0; x < image.width; x += 1) {
      let sum = 0;
      let count = 0;
      for (let offset = -radius; offset <= radius; offset += 1) {
        const sampleY = y + offset;
        if (sampleY >= 0 && sampleY < image.height) {
          sum += horizontal[sampleY * image.width + x] ?? 0;
          count += 1;
        }
      }
      output[y * image.width + x] = Math.round(sum / count);
    }
  }
  return { ...image, data: output };
}

function validateDimensions(width: number, height: number): void {
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 128 ||
    height < 128 ||
    width > 4096 ||
    height > 4096
  ) {
    throw new RangeError("Fixture dimensions must be integers from 128 through 4096");
  }
}

function byte(value: number, name: string): number {
  if (!Number.isInteger(value) || value < 0 || value > 255) {
    throw new RangeError(`${name} must be an integer from 0 through 255`);
  }
  return value;
}

function clampByte(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value)));
}
