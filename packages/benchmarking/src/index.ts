export { rasterizeCanonicalTarget } from "./canonical-raster.js";
export type { CanonicalTargetRaster } from "./canonical-raster.js";
export { composeScene, projectCanonicalPoint } from "./scene.js";
export type { SceneDegradationOptions, SceneOcclusion, SceneOptions } from "./scene.js";
export { evaluateScene, requiredLandmark } from "./pipeline.js";
export type { PipelineOptions, PipelineResult, RectificationStrategy } from "./pipeline.js";
export { runDistanceSweep } from "./distance-sweep.js";
export type { DistanceSweepOptions, DistanceSweepPoint } from "./distance-sweep.js";
export { runShearSweep } from "./shear-sweep.js";
export type { ShearSweepOptions, ShearSweepPoint } from "./shear-sweep.js";
export { runRollSweep } from "./roll-sweep.js";
export type { RollSweepOptions, RollSweepPoint } from "./roll-sweep.js";
export { runOffCenterSweep } from "./off-center-sweep.js";
export type { OffCenterSweepOptions, OffCenterSweepPoint } from "./off-center-sweep.js";
export { runDegradationSweep } from "./degradation-sweep.js";
export type {
  DegradationSweepCase,
  DegradationSweepOptions,
  DegradationSweepPoint
} from "./degradation-sweep.js";
export { runVideoBenchmark } from "./video-benchmark.js";
export type {
  TimingSummary,
  VideoBenchmarkOptions,
  VideoBenchmarkReport,
  VideoBenchmarkStrategySummary,
  VideoBenchmarkVideoReport,
  VideoStreamMetadata
} from "./video-benchmark.js";
