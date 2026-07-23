import type { GrayImage, NormalizationOptions, RectifiedImage } from "./types.js";

const CHANNELS: Readonly<Record<RectifiedImage["format"], number>> = {
  gray8: 1,
  rgb8: 3,
  rgba8: 4
};

/** Validates and converts a platform-neutral raster to owned, packed grayscale. */
export function toGrayscale(image: RectifiedImage): GrayImage {
  const channels = CHANNELS[image.format];
  const rowBytes = image.width * channels;
  const rowStride = image.rowStride ?? rowBytes;
  validateImage(image, rowBytes, rowStride);
  const output = new Uint8Array(image.width * image.height);

  for (let y = 0; y < image.height; y += 1) {
    const sourceRow = y * rowStride;
    const targetRow = y * image.width;
    for (let x = 0; x < image.width; x += 1) {
      const source = sourceRow + x * channels;
      if (image.format === "gray8") {
        output[targetRow + x] = image.data[source] ?? 0;
      } else {
        const red = image.data[source] ?? 0;
        const green = image.data[source + 1] ?? 0;
        const blue = image.data[source + 2] ?? 0;
        output[targetRow + x] = (red * 77 + green * 150 + blue * 29 + 128) >>> 8;
      }
    }
  }
  return { width: image.width, height: image.height, format: "gray8", data: output };
}

/**
 * Removes smooth illumination variation with a local box mean, then performs
 * robust percentile stretching. Output is deterministic and tightly packed.
 */
export function normalizeRectifiedImage(
  image: RectifiedImage,
  options: NormalizationOptions = {}
): GrayImage {
  const grayscale = toGrayscale(image);
  const polarity = options.polarity ?? "dark-on-light";
  const source =
    polarity === "dark-on-light"
      ? grayscale.data
      : Uint8Array.from(grayscale.data, (value) => 255 - value);
  const blackPercentile = options.blackPercentile ?? 0.02;
  const whitePercentile = options.whitePercentile ?? 0.98;
  validatePercentiles(blackPercentile, whitePercentile);

  const scale = Math.min(image.width, image.height) / 1000;
  const radius = Math.max(1, Math.round(((options.localWindow ?? 64) * scale) / 2));
  const integral = createIntegralImage(source, image.width, image.height);
  const flattened = new Uint8Array(source.length);
  const reference = percentile(source, whitePercentile);

  for (let y = 0; y < image.height; y += 1) {
    for (let x = 0; x < image.width; x += 1) {
      const x0 = Math.max(0, x - radius);
      const y0 = Math.max(0, y - radius);
      const x1 = Math.min(image.width - 1, x + radius);
      const y1 = Math.min(image.height - 1, y + radius);
      const localMean = boxMean(integral, image.width, x0, y0, x1, y1);
      const value = (source[y * image.width + x] ?? 0) - localMean + reference;
      flattened[y * image.width + x] = clampByte(value);
    }
  }

  const black = percentile(flattened, blackPercentile);
  const white = percentile(flattened, whitePercentile);
  const range = Math.max(1, white - black);
  const normalized = Uint8Array.from(flattened, (value) =>
    clampByte(((value - black) * 255) / range)
  );
  return {
    width: image.width,
    height: image.height,
    format: "gray8",
    data: normalized
  };
}

/** Returns an exact histogram percentile for an 8-bit raster. */
export function percentile(data: Uint8Array, fraction: number): number {
  if (data.length === 0) throw new RangeError("Cannot compute a percentile of empty data");
  if (!Number.isFinite(fraction) || fraction < 0 || fraction > 1) {
    throw new RangeError("Percentile must be between 0 and 1");
  }
  const histogram = new Uint32Array(256);
  for (const value of data) histogram[value] = (histogram[value] ?? 0) + 1;
  const target = Math.floor((data.length - 1) * fraction);
  let cumulative = 0;
  for (let value = 0; value < histogram.length; value += 1) {
    cumulative += histogram[value] ?? 0;
    if (cumulative > target) return value;
  }
  return 255;
}

function validateImage(image: RectifiedImage, rowBytes: number, rowStride: number): void {
  if (
    !Number.isInteger(image.width) ||
    !Number.isInteger(image.height) ||
    image.width < 1 ||
    image.height < 1
  ) {
    throw new RangeError("Image dimensions must be positive integers");
  }
  if (!Number.isInteger(rowStride) || rowStride < rowBytes) {
    throw new RangeError("rowStride is smaller than a packed image row");
  }
  const required = (image.height - 1) * rowStride + rowBytes;
  if (image.data.length < required) {
    throw new RangeError(`Image buffer needs ${required} bytes, received ${image.data.length}`);
  }
}

function validatePercentiles(black: number, white: number): void {
  if (
    !Number.isFinite(black) ||
    !Number.isFinite(white) ||
    black < 0 ||
    white > 1 ||
    black >= white
  ) {
    throw new RangeError("Normalization percentiles must satisfy 0 ≤ black < white ≤ 1");
  }
}

function createIntegralImage(data: Uint8Array, width: number, height: number): Float64Array {
  const stride = width + 1;
  const integral = new Float64Array(stride * (height + 1));
  for (let y = 1; y <= height; y += 1) {
    let rowSum = 0;
    for (let x = 1; x <= width; x += 1) {
      rowSum += data[(y - 1) * width + x - 1] ?? 0;
      integral[y * stride + x] = (integral[(y - 1) * stride + x] ?? 0) + rowSum;
    }
  }
  return integral;
}

function boxMean(
  integral: Float64Array,
  width: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number
): number {
  const stride = width + 1;
  const left = x0;
  const top = y0;
  const right = x1 + 1;
  const bottom = y1 + 1;
  const sum =
    (integral[bottom * stride + right] ?? 0) -
    (integral[top * stride + right] ?? 0) -
    (integral[bottom * stride + left] ?? 0) +
    (integral[top * stride + left] ?? 0);
  return sum / ((right - left) * (bottom - top));
}

function clampByte(value: number): number {
  return Math.max(0, Math.min(255, Math.round(value)));
}
