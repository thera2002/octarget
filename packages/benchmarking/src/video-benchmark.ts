import { spawn, spawnSync } from "node:child_process";
import { performance } from "node:perf_hooks";
import { CANONICAL_SIZE } from "@octarget/core";
import { decodeRectifiedTarget } from "@octarget/decoder";
import { detectClassicalTargets } from "@octarget/detector";
import { rectifyFromCorrespondences, selectRectificationSize } from "@octarget/vision";
import { requiredLandmark, type RectificationStrategy } from "./pipeline.js";

const DEFAULT_VIDEO_DIRECTORY = "examples/video";
const DEFAULT_STRATEGIES: readonly RectificationStrategy[] = ["fixed800", "adaptive"];

export interface VideoBenchmarkOptions {
  readonly videoDirectory?: string;
  readonly maxFramesPerVideo?: number;
  readonly strategies?: readonly string[];
}

export interface VideoBenchmarkReport {
  readonly format: "octarget-video-benchmark-v1";
  readonly generatedAt: string;
  readonly options: {
    readonly videoDirectory: string;
    readonly maxFramesPerVideo?: number;
    readonly strategies: readonly RectificationStrategy[];
  };
  readonly videos: readonly VideoBenchmarkVideoReport[];
  readonly aggregate: Record<RectificationStrategy, VideoBenchmarkStrategySummary>;
}

export interface VideoBenchmarkVideoReport {
  readonly filePath: string;
  readonly metadata: VideoStreamMetadata;
  readonly strategies: Record<RectificationStrategy, VideoBenchmarkStrategySummary>;
}

export interface VideoBenchmarkStrategySummary {
  readonly frames: number;
  readonly detections: number;
  readonly decodes: number;
  readonly rectificationErrors: number;
  readonly decodeErrors: number;
  readonly detectionRate: number;
  readonly decodeRate: number;
  readonly decodeGivenDetectionRate: number;
  readonly dominantPayload?: {
    readonly id: string;
    readonly hits: number;
    readonly ratio: number;
  };
  readonly canonicalSizes: Record<string, number>;
  readonly timingsMs: {
    readonly detect: TimingSummary;
    readonly rectify: TimingSummary;
    readonly decode: TimingSummary;
    readonly total: TimingSummary;
  };
}

export interface TimingSummary {
  readonly mean: number;
  readonly p95: number;
  readonly minimum: number;
  readonly maximum: number;
}

export interface VideoStreamMetadata {
  readonly width: number;
  readonly height: number;
  readonly fps: number;
  readonly durationSeconds: number;
  readonly codecName?: string;
}

interface StrategyAccumulator {
  frames: number;
  detections: number;
  decodes: number;
  rectificationErrors: number;
  decodeErrors: number;
  payloadHits: Map<string, number>;
  canonicalSizes: Map<number, number>;
  detectTimings: number[];
  rectifyTimings: number[];
  decodeTimings: number[];
  totalTimings: number[];
}

export async function runVideoBenchmark(
  options: VideoBenchmarkOptions = {}
): Promise<VideoBenchmarkReport> {
  const videoDirectory = options.videoDirectory ?? DEFAULT_VIDEO_DIRECTORY;
  const strategies = normalizeStrategies(options.strategies);
  const maxFramesPerVideo = options.maxFramesPerVideo;
  if (
    maxFramesPerVideo !== undefined &&
    (!Number.isInteger(maxFramesPerVideo) || maxFramesPerVideo <= 0)
  ) {
    throw new RangeError("maxFramesPerVideo must be a positive integer");
  }

  const files = listVideoFiles(videoDirectory);
  if (files.length === 0) {
    throw new Error(`No .mp4 videos found in ${videoDirectory}`);
  }

  const videoReports: VideoBenchmarkVideoReport[] = [];
  for (const filePath of files) {
    const metadata = probeVideo(filePath);
    const accumulators = createAccumulators(strategies);
    await benchmarkVideoFile(filePath, metadata, accumulators, strategies, maxFramesPerVideo);
    videoReports.push({
      filePath,
      metadata,
      strategies: finalizeAccumulators(accumulators)
    });
  }

  const aggregateAccumulators = createAccumulators(strategies);
  for (const video of videoReports) {
    for (const strategy of strategies) {
      mergeSummaries(aggregateAccumulators[strategy], video.strategies[strategy]);
    }
  }

  return {
    format: "octarget-video-benchmark-v1",
    generatedAt: new Date().toISOString(),
    options: {
      videoDirectory,
      ...(maxFramesPerVideo === undefined ? {} : { maxFramesPerVideo }),
      strategies
    },
    videos: videoReports,
    aggregate: finalizeAccumulators(aggregateAccumulators)
  };
}

function normalizeStrategies(
  input: readonly string[] | undefined
): readonly RectificationStrategy[] {
  const strategies = input ?? DEFAULT_STRATEGIES;
  const normalized: RectificationStrategy[] = [];
  for (const strategy of strategies) {
    if (strategy === "fixed800" || strategy === "adaptive") {
      normalized.push(strategy);
      continue;
    }
    throw new RangeError(`Unsupported strategy: ${strategy}`);
  }
  const unique = [...new Set(normalized)];
  if (unique.length === 0) throw new RangeError("At least one strategy is required");
  return unique;
}

function listVideoFiles(videoDirectory: string): readonly string[] {
  const result = spawnSync(
    "find",
    [videoDirectory, "-maxdepth", "1", "-type", "f", "-name", "*.mp4"],
    {
      encoding: "utf8"
    }
  );
  if (result.status !== 0) {
    const stderr = result.stderr.trim();
    throw new Error(stderr.length === 0 ? `Unable to list videos in ${videoDirectory}` : stderr);
  }
  return result.stdout
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0)
    .sort((left, right) => left.localeCompare(right));
}

function probeVideo(filePath: string): VideoStreamMetadata {
  const result = spawnSync(
    "ffprobe",
    [
      "-v",
      "error",
      "-select_streams",
      "v:0",
      "-show_entries",
      "stream=width,height,avg_frame_rate,duration,codec_name",
      "-of",
      "json",
      filePath
    ],
    { encoding: "utf8" }
  );
  if (result.status !== 0) {
    const stderr = result.stderr.trim();
    throw new Error(stderr.length === 0 ? `ffprobe failed for ${filePath}` : stderr);
  }
  const parsed = JSON.parse(result.stdout) as {
    readonly streams?: readonly {
      readonly width?: number;
      readonly height?: number;
      readonly avg_frame_rate?: string;
      readonly duration?: string;
      readonly codec_name?: string;
    }[];
  };
  const stream = parsed.streams?.[0];
  if (stream?.width === undefined || stream.height === undefined) {
    throw new Error(`ffprobe did not return dimensions for ${filePath}`);
  }
  return {
    width: stream.width,
    height: stream.height,
    fps: parseRate(stream.avg_frame_rate),
    durationSeconds: parseNumber(stream.duration),
    ...(stream.codec_name === undefined ? {} : { codecName: stream.codec_name })
  };
}

function parseRate(value: string | undefined): number {
  if (value === undefined || value.length === 0) return 0;
  const [numeratorRaw, denominatorRaw] = value.split("/");
  const numerator = Number(numeratorRaw);
  const denominator = Number(denominatorRaw);
  if (!Number.isFinite(numerator) || !Number.isFinite(denominator) || denominator === 0) return 0;
  return numerator / denominator;
}

function parseNumber(value: string | undefined): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

function createAccumulators(
  strategies: readonly RectificationStrategy[]
): Record<RectificationStrategy, StrategyAccumulator> {
  const result: Partial<Record<RectificationStrategy, StrategyAccumulator>> = {};
  for (const strategy of strategies) {
    result[strategy] = {
      frames: 0,
      detections: 0,
      decodes: 0,
      rectificationErrors: 0,
      decodeErrors: 0,
      payloadHits: new Map(),
      canonicalSizes: new Map(),
      detectTimings: [],
      rectifyTimings: [],
      decodeTimings: [],
      totalTimings: []
    };
  }
  return result as Record<RectificationStrategy, StrategyAccumulator>;
}

async function benchmarkVideoFile(
  filePath: string,
  metadata: VideoStreamMetadata,
  accumulators: Record<RectificationStrategy, StrategyAccumulator>,
  strategies: readonly RectificationStrategy[],
  maxFramesPerVideo: number | undefined
): Promise<void> {
  const frameBytes = metadata.width * metadata.height * 3;
  const ffmpeg = spawn(
    "ffmpeg",
    ["-v", "error", "-i", filePath, "-f", "rawvideo", "-pix_fmt", "rgb24", "-vsync", "0", "-"],
    {
      stdio: ["ignore", "pipe", "pipe"]
    }
  );
  const ffmpegClosed = new Promise<number>((resolve) => {
    ffmpeg.on("close", (exitCode) => resolve(exitCode ?? 0));
  });

  const stderrChunks: Buffer[] = [];
  ffmpeg.stderr.on("data", (chunk: Buffer) => {
    stderrChunks.push(chunk);
  });

  let remainder = Buffer.alloc(0);
  let frames = 0;
  let stoppedEarly = false;

  for await (const chunk of ffmpeg.stdout) {
    remainder = Buffer.concat([remainder, chunk]);
    while (remainder.length >= frameBytes) {
      const frameBuffer = remainder.subarray(0, frameBytes);
      remainder = remainder.subarray(frameBytes);
      frames += 1;
      const frame = {
        width: metadata.width,
        height: metadata.height,
        format: "rgb8" as const,
        data: new Uint8Array(frameBuffer)
      };
      for (const strategy of strategies) {
        processFrame(frame, strategy, accumulators[strategy]);
      }
      if (maxFramesPerVideo !== undefined && frames >= maxFramesPerVideo) {
        stoppedEarly = true;
        ffmpeg.kill("SIGTERM");
        break;
      }
    }
    if (stoppedEarly) break;
  }

  const code = await ffmpegClosed;
  if (code !== 0 && !stoppedEarly) {
    const stderr = Buffer.concat(stderrChunks).toString("utf8").trim();
    throw new Error(stderr.length === 0 ? `ffmpeg failed while reading ${filePath}` : stderr);
  }
}

function processFrame(
  frame: {
    readonly width: number;
    readonly height: number;
    readonly format: "rgb8";
    readonly data: Uint8Array;
  },
  strategy: RectificationStrategy,
  accumulator: StrategyAccumulator
): void {
  const started = performance.now();
  accumulator.frames += 1;

  const detectionStarted = performance.now();
  const detection = detectClassicalTargets(frame, { minimumConfidence: 0.2 })[0];
  accumulator.detectTimings.push(performance.now() - detectionStarted);
  if (detection === undefined) {
    accumulator.totalTimings.push(performance.now() - started);
    return;
  }

  accumulator.detections += 1;
  const sourcePoints = detection.landmarks.map((landmark) => landmark.point);
  const canonicalPoints = detection.landmarks.map(
    (landmark) => requiredLandmark(landmark.index).center
  );

  const rectificationSize = selectRectificationSize(strategy, sourcePoints, canonicalPoints);
  incrementMap(accumulator.canonicalSizes, rectificationSize);

  let rectified: ReturnType<typeof rectifyFromCorrespondences>;
  const rectifyStarted = performance.now();
  try {
    rectified = rectifyFromCorrespondences(frame, sourcePoints, canonicalPoints, {
      width: rectificationSize,
      height: rectificationSize,
      canonicalSize: CANONICAL_SIZE
    });
    accumulator.rectifyTimings.push(performance.now() - rectifyStarted);
  } catch {
    accumulator.rectificationErrors += 1;
    accumulator.totalTimings.push(performance.now() - started);
    return;
  }

  const decodeStarted = performance.now();
  try {
    const decoded = decodeRectifiedTarget(rectified.image);
    accumulator.decodeTimings.push(performance.now() - decodeStarted);
    if (decoded.decode.ok) {
      accumulator.decodes += 1;
      const key = `${decoded.decode.payload.major}:${decoded.decode.payload.minor}`;
      incrementMap(accumulator.payloadHits, key);
    }
  } catch {
    accumulator.decodeErrors += 1;
  }

  accumulator.totalTimings.push(performance.now() - started);
}

function finalizeAccumulators(
  accumulators: Record<RectificationStrategy, StrategyAccumulator>
): Record<RectificationStrategy, VideoBenchmarkStrategySummary> {
  return {
    fixed800: finalizeAccumulator(accumulators.fixed800),
    adaptive: finalizeAccumulator(accumulators.adaptive)
  };
}

function finalizeAccumulator(accumulator: StrategyAccumulator): VideoBenchmarkStrategySummary {
  const dominantPayload = dominantPayloadEntry(accumulator.payloadHits, accumulator.decodes);
  return {
    frames: accumulator.frames,
    detections: accumulator.detections,
    decodes: accumulator.decodes,
    rectificationErrors: accumulator.rectificationErrors,
    decodeErrors: accumulator.decodeErrors,
    detectionRate: ratio(accumulator.detections, accumulator.frames),
    decodeRate: ratio(accumulator.decodes, accumulator.frames),
    decodeGivenDetectionRate: ratio(accumulator.decodes, accumulator.detections),
    ...(dominantPayload === undefined ? {} : { dominantPayload }),
    canonicalSizes: Object.fromEntries(
      [...accumulator.canonicalSizes.entries()]
        .sort(([left], [right]) => left - right)
        .map(([size, count]) => [String(size), count])
    ),
    timingsMs: {
      detect: summarizeTimings(accumulator.detectTimings),
      rectify: summarizeTimings(accumulator.rectifyTimings),
      decode: summarizeTimings(accumulator.decodeTimings),
      total: summarizeTimings(accumulator.totalTimings)
    }
  };
}

function ratio(numerator: number, denominator: number): number {
  if (denominator <= 0) return 0;
  return numerator / denominator;
}

function dominantPayloadEntry(
  hits: Map<string, number>,
  totalDecodes: number
): VideoBenchmarkStrategySummary["dominantPayload"] | undefined {
  let bestId: string | undefined;
  let bestCount = 0;
  for (const [id, count] of hits.entries()) {
    if (count > bestCount) {
      bestId = id;
      bestCount = count;
    }
  }
  if (bestId === undefined || bestCount === 0) return undefined;
  return { id: bestId, hits: bestCount, ratio: ratio(bestCount, totalDecodes) };
}

function summarizeTimings(timings: readonly number[]): TimingSummary {
  if (timings.length === 0) {
    return { mean: 0, p95: 0, minimum: 0, maximum: 0 };
  }
  const sorted = [...timings].sort((left, right) => left - right);
  const total = timings.reduce((sum, current) => sum + current, 0);
  const p95Index = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95));
  const minimum = sorted[0] ?? 0;
  const maximum = sorted[sorted.length - 1] ?? 0;
  const p95 = sorted[p95Index] ?? maximum;
  return {
    mean: total / timings.length,
    p95,
    minimum,
    maximum
  };
}

function incrementMap<T>(map: Map<T, number>, key: T): void {
  map.set(key, (map.get(key) ?? 0) + 1);
}

function mergeSummaries(target: StrategyAccumulator, summary: VideoBenchmarkStrategySummary): void {
  target.frames += summary.frames;
  target.detections += summary.detections;
  target.decodes += summary.decodes;
  target.rectificationErrors += summary.rectificationErrors;
  target.decodeErrors += summary.decodeErrors;
  if (summary.dominantPayload !== undefined) {
    incrementMap(target.payloadHits, summary.dominantPayload.id);
  }
  for (const [size, count] of Object.entries(summary.canonicalSizes)) {
    const numericSize = Number(size);
    if (Number.isFinite(numericSize)) {
      target.canonicalSizes.set(numericSize, (target.canonicalSizes.get(numericSize) ?? 0) + count);
    }
  }
  // Aggregate timing summaries conservatively by weighting with frame counts.
  if (summary.frames > 0) {
    target.detectTimings.push(summary.timingsMs.detect.mean);
    target.totalTimings.push(summary.timingsMs.total.mean);
  }
  if (summary.detections > 0) {
    target.rectifyTimings.push(summary.timingsMs.rectify.mean);
    target.decodeTimings.push(summary.timingsMs.decode.mean);
  }
}
