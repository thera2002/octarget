// @ts-check

import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

/**
 * @typedef {"fixed800" | "adaptive"} RectificationStrategy
 */

/**
 * @typedef {{
 *   frames: number;
 *   detectionRate: number;
 *   decodeRate: number;
 *   decodeGivenDetectionRate: number;
 *   timingsMs: {
 *     detect: { mean: number };
 *     total: { mean: number };
 *   };
 * }} StrategySummary
 */

/**
 * @typedef {{
 *   aggregate: Record<RectificationStrategy, StrategySummary>;
 * }} VideoBenchmarkReport
 */

/**
 * @param {readonly string[]} argv
 * @returns {{
 *   videoDirectory: string;
 *   reportPath: string;
 *   maxFramesPerVideo: number | undefined;
 * }}
 */
function parseArguments(argv) {
  let videoDirectory = resolve(process.cwd(), "examples/video");
  let reportPath = resolve(
    dirname(fileURLToPath(import.meta.url)),
    "../reports/video-benchmark.json"
  );
  let maxFramesPerVideo;

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === "--videos") {
      const value = argv[index + 1];
      if (value === undefined) throw new Error("--videos requires a path");
      videoDirectory = resolve(process.cwd(), value);
      index += 1;
      continue;
    }
    if (argument === "--out") {
      const value = argv[index + 1];
      if (value === undefined) throw new Error("--out requires a path");
      reportPath = resolve(process.cwd(), value);
      index += 1;
      continue;
    }
    if (argument === "--max-frames") {
      const value = argv[index + 1];
      if (value === undefined) throw new Error("--max-frames requires a number");
      const parsed = Number(value);
      if (!Number.isInteger(parsed) || parsed <= 0) {
        throw new Error("--max-frames must be a positive integer");
      }
      maxFramesPerVideo = parsed;
      index += 1;
      continue;
    }
    throw new Error(`Unknown argument: ${argument}`);
  }

  return { videoDirectory, reportPath, maxFramesPerVideo };
}

/**
 * @param {unknown} value
 * @returns {value is Record<string, unknown>}
 */
function isRecord(value) {
  return typeof value === "object" && value !== null;
}

/**
 * @param {unknown} value
 * @param {string} fieldName
 * @returns {number}
 */
function requireNumber(value, fieldName) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error(`Expected numeric field: ${fieldName}`);
  }
  return value;
}

/**
 * @param {unknown} value
 * @returns {value is StrategySummary}
 */
function isStrategySummary(value) {
  if (!isRecord(value)) return false;
  if (typeof value.frames !== "number") return false;
  if (typeof value.detectionRate !== "number") return false;
  if (typeof value.decodeRate !== "number") return false;
  if (typeof value.decodeGivenDetectionRate !== "number") return false;
  if (!isRecord(value.timingsMs)) return false;
  if (!isRecord(value.timingsMs.detect) || !isRecord(value.timingsMs.total)) return false;
  return (
    typeof value.timingsMs.detect.mean === "number" &&
    typeof value.timingsMs.total.mean === "number"
  );
}

/**
 * @param {unknown} value
 * @returns {VideoBenchmarkReport}
 */
function requireVideoBenchmarkReport(value) {
  if (!isRecord(value)) throw new Error("Benchmark report is not an object");
  const aggregate = value.aggregate;
  if (!isRecord(aggregate)) throw new Error("Benchmark report.aggregate is missing");
  const fixed800 = aggregate.fixed800;
  const adaptive = aggregate.adaptive;
  if (!isStrategySummary(fixed800) || !isStrategySummary(adaptive)) {
    throw new Error("Benchmark report aggregate summaries are invalid");
  }
  return {
    aggregate: {
      fixed800,
      adaptive
    }
  };
}

/**
 * @param {unknown} value
 * @returns {value is (options: { videoDirectory: string; maxFramesPerVideo?: number }) => Promise<unknown>}
 */
function isRunVideoBenchmark(value) {
  return typeof value === "function";
}

const { videoDirectory, reportPath, maxFramesPerVideo } = parseArguments(process.argv.slice(2));
/** @type {unknown} */
const benchmarkModuleUnknown = await import("../dist/index.js");
if (!isRecord(benchmarkModuleUnknown)) {
  throw new Error("Benchmark module export is invalid");
}
const runVideoBenchmarkCandidate = benchmarkModuleUnknown.runVideoBenchmark;
if (!isRunVideoBenchmark(runVideoBenchmarkCandidate)) {
  throw new Error("runVideoBenchmark export is missing or invalid");
}
const runVideoBenchmark = runVideoBenchmarkCandidate;
const rawReport = await runVideoBenchmark({
  videoDirectory,
  ...(maxFramesPerVideo === undefined ? {} : { maxFramesPerVideo })
});
const report = requireVideoBenchmarkReport(rawReport);

await mkdir(dirname(reportPath), { recursive: true });
await writeFile(reportPath, `${JSON.stringify(rawReport, null, 2)}\n`, "utf8");

/**
 * @type {Array<{
 *   strategy: RectificationStrategy;
 *   frames: number;
 *   detectionRate: string;
 *   decodeRate: string;
 *   decodeGivenDetectionRate: string;
 *   detectMeanMs: string;
 *   totalMeanMs: string;
 * }>}
 */
const rows = [];
const strategies = /** @type {const} */ (["fixed800", "adaptive"]);
for (const strategy of strategies) {
  const summary = report.aggregate[strategy];
  const frames = requireNumber(summary.frames, `${strategy}.frames`);
  const detectionRate = requireNumber(summary.detectionRate, `${strategy}.detectionRate`);
  const decodeRate = requireNumber(summary.decodeRate, `${strategy}.decodeRate`);
  const decodeGivenDetectionRate = requireNumber(
    summary.decodeGivenDetectionRate,
    `${strategy}.decodeGivenDetectionRate`
  );
  const detectMean = requireNumber(
    summary.timingsMs.detect.mean,
    `${strategy}.timingsMs.detect.mean`
  );
  const totalMean = requireNumber(summary.timingsMs.total.mean, `${strategy}.timingsMs.total.mean`);
  rows.push({
    strategy,
    frames,
    detectionRate: detectionRate.toFixed(3),
    decodeRate: decodeRate.toFixed(3),
    decodeGivenDetectionRate: decodeGivenDetectionRate.toFixed(3),
    detectMeanMs: detectMean.toFixed(2),
    totalMeanMs: totalMean.toFixed(2)
  });
}

console.log(`Wrote ${reportPath}`);
console.table(rows);
