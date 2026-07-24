import { decodeTargetProbabilities, type DecodeResult, type SampledSymbol } from "@octarget/core";
import type { ScanObservation, ScanSession, ScanSessionOptions, ScanUpdate } from "./types.js";

const DEFAULT_MINIMUM_TARGET_WIDTH_PIXELS = 110;
const DEFAULT_MINIMUM_EVIDENCE_FRAMES = 3;
const DEFAULT_MAXIMUM_MISSED_FRAMES = 5;
const DEFAULT_MINIMUM_DETECTION_CONFIDENCE = 0.42;
const DEFAULT_IMMEDIATE_DETECTION_CONFIDENCE = 0.8;
const DEFAULT_IMMEDIATE_MEAN_SAMPLE_CONFIDENCE = 0.9;
const DEFAULT_IMMEDIATE_OUTLINE_CONTRAST = 0.35;
const PROBABILITY_FLOOR = 1e-5;

/** Creates a stateful multi-frame evidence accumulator for one scan session. */
export function createScanSession(options: ScanSessionOptions = {}): ScanSession {
  const normalized = normalizeOptions(options);
  let state = createState();

  return {
    observe(observation): ScanUpdate {
      if (!isDetected(observation, normalized.minimumDetectionConfidence)) {
        state.missedFrames += 1;
        if (state.missedFrames >= normalized.maximumMissedFrames) {
          state = { ...createState(), phase: "lost" };
        }
        return update(state);
      }

      state.missedFrames = 0;
      const targetWidth = observation.targetWidthPixels;
      state.targetWidthPixels = targetWidth;
      if (targetWidth < normalized.minimumTargetWidthPixels || observation.samples === undefined) {
        state.phase = "approach";
        const event = state.approachNotified
          ? undefined
          : {
              type: "approach" as const,
              targetWidthPixels: targetWidth,
              reason: "undersampled" as const
            };
        state.approachNotified = true;
        return update(state, event);
      }

      const immediateDecode = decodeImmediately(observation, normalized);
      if (immediateDecode?.ok) {
        state.evidenceFrames = 1;
        state.decode = immediateDecode;
        state.phase = "identified";
        const event = state.identifiedNotified
          ? undefined
          : {
              type: "identified" as const,
              payload: immediateDecode.payload,
              evidenceFrames: state.evidenceFrames
            };
        state.identifiedNotified = true;
        return update(state, event);
      }

      accumulate(state, observation.samples);
      state.evidenceFrames += 1;
      if (state.evidenceFrames < normalized.minimumEvidenceFrames) {
        state.phase = "confirming";
        return update(state);
      }

      const decode = decodeTargetProbabilities(fusedSamples(state));
      state.decode = decode;
      if (decode.ok) {
        state.phase = "identified";
        const event = state.identifiedNotified
          ? undefined
          : {
              type: "identified" as const,
              payload: decode.payload,
              evidenceFrames: state.evidenceFrames
            };
        state.identifiedNotified = true;
        return update(state, event);
      }

      state.phase = "approach";
      const event = state.approachNotified
        ? undefined
        : {
            type: "approach" as const,
            targetWidthPixels: targetWidth,
            reason: "unconfirmed" as const
          };
      state.approachNotified = true;
      return update(state, event);
    },
    reset(): ScanUpdate {
      state = createState();
      return update(state);
    }
  };
}

interface Evidence {
  logZero: number;
  logOne: number;
}

interface SessionState {
  phase: ScanUpdate["phase"];
  evidence: Map<number, Evidence>;
  evidenceFrames: number;
  missedFrames: number;
  approachNotified: boolean;
  identifiedNotified: boolean;
  targetWidthPixels?: number;
  decode?: DecodeResult;
}

function createState(): SessionState {
  return {
    phase: "searching",
    evidence: new Map(),
    evidenceFrames: 0,
    missedFrames: 0,
    approachNotified: false,
    identifiedNotified: false
  };
}

function normalizeOptions(options: ScanSessionOptions): Required<ScanSessionOptions> {
  const minimumTargetWidthPixels =
    options.minimumTargetWidthPixels ?? DEFAULT_MINIMUM_TARGET_WIDTH_PIXELS;
  const minimumEvidenceFrames = options.minimumEvidenceFrames ?? DEFAULT_MINIMUM_EVIDENCE_FRAMES;
  const maximumMissedFrames = options.maximumMissedFrames ?? DEFAULT_MAXIMUM_MISSED_FRAMES;
  const minimumDetectionConfidence =
    options.minimumDetectionConfidence ?? DEFAULT_MINIMUM_DETECTION_CONFIDENCE;
  const immediateDetectionConfidence =
    options.immediateDetectionConfidence ?? DEFAULT_IMMEDIATE_DETECTION_CONFIDENCE;
  const immediateMeanSampleConfidence =
    options.immediateMeanSampleConfidence ?? DEFAULT_IMMEDIATE_MEAN_SAMPLE_CONFIDENCE;
  const immediateOutlineContrast =
    options.immediateOutlineContrast ?? DEFAULT_IMMEDIATE_OUTLINE_CONTRAST;
  if (!Number.isFinite(minimumTargetWidthPixels) || minimumTargetWidthPixels < 1) {
    throw new RangeError("minimumTargetWidthPixels must be greater than zero");
  }
  if (!Number.isInteger(minimumEvidenceFrames) || minimumEvidenceFrames < 1) {
    throw new RangeError("minimumEvidenceFrames must be a positive integer");
  }
  if (!Number.isInteger(maximumMissedFrames) || maximumMissedFrames < 1) {
    throw new RangeError("maximumMissedFrames must be a positive integer");
  }
  if (
    !Number.isFinite(minimumDetectionConfidence) ||
    minimumDetectionConfidence < 0 ||
    minimumDetectionConfidence > 1
  ) {
    throw new RangeError("minimumDetectionConfidence must be between zero and one");
  }
  validateUnitInterval(immediateDetectionConfidence, "immediateDetectionConfidence");
  validateUnitInterval(immediateMeanSampleConfidence, "immediateMeanSampleConfidence");
  if (!Number.isFinite(immediateOutlineContrast) || immediateOutlineContrast < 0) {
    throw new RangeError("immediateOutlineContrast must be greater than or equal to zero");
  }
  return {
    minimumTargetWidthPixels,
    minimumEvidenceFrames,
    maximumMissedFrames,
    minimumDetectionConfidence,
    immediateDetectionConfidence,
    immediateMeanSampleConfidence,
    immediateOutlineContrast
  };
}

function validateUnitInterval(value: number, name: string): void {
  if (!Number.isFinite(value) || value < 0 || value > 1) {
    throw new RangeError(`${name} must be between zero and one`);
  }
}

function isDetected(
  observation: ScanObservation,
  minimumConfidence: number
): observation is ScanObservation & { readonly targetWidthPixels: number } {
  return (
    observation.targetWidthPixels !== undefined &&
    observation.targetWidthPixels > 0 &&
    (observation.detectionConfidence ?? 1) >= minimumConfidence
  );
}

function decodeImmediately(
  observation: ScanObservation,
  options: Required<ScanSessionOptions>
): DecodeResult | undefined {
  if (
    observation.samples === undefined ||
    observation.detectionConfidence === undefined ||
    observation.meanSampleConfidence === undefined ||
    observation.outlineContrast === undefined ||
    observation.detectionConfidence < options.immediateDetectionConfidence ||
    observation.meanSampleConfidence < options.immediateMeanSampleConfidence ||
    observation.outlineContrast < options.immediateOutlineContrast
  ) {
    return undefined;
  }
  return decodeTargetProbabilities(observation.samples);
}

function accumulate(state: SessionState, samples: readonly SampledSymbol[]): void {
  for (const sample of samples) {
    const weight = Math.max(0, Math.min(1, sample.confidence));
    const evidence = state.evidence.get(sample.index) ?? {
      logZero: 0,
      logOne: 0
    };
    evidence.logZero += Math.log(clampProbability(sample.probabilityZero)) * weight;
    evidence.logOne += Math.log(clampProbability(sample.probabilityOne)) * weight;
    state.evidence.set(sample.index, evidence);
  }
}

function fusedSamples(state: SessionState): readonly SampledSymbol[] {
  return [...state.evidence.entries()]
    .sort(([left], [right]) => left - right)
    .map(([index, evidence]) => {
      const maximum = Math.max(evidence.logZero, evidence.logOne);
      const zero = Math.exp(evidence.logZero - maximum);
      const one = Math.exp(evidence.logOne - maximum);
      const probabilityOne = one / (zero + one);
      const confidence = Math.min(1, Math.abs(probabilityOne - 0.5) * 2);
      return { index, probabilityZero: 1 - probabilityOne, probabilityOne, confidence };
    });
}

function clampProbability(value: number): number {
  if (!Number.isFinite(value)) return PROBABILITY_FLOOR;
  return Math.max(PROBABILITY_FLOOR, Math.min(1 - PROBABILITY_FLOOR, value));
}

function update(state: SessionState, event?: ScanUpdate["event"]): ScanUpdate {
  return {
    phase: state.phase,
    evidenceFrames: state.evidenceFrames,
    missedFrames: state.missedFrames,
    ...(state.targetWidthPixels === undefined
      ? {}
      : { targetWidthPixels: state.targetWidthPixels }),
    ...(state.decode === undefined ? {} : { decode: state.decode }),
    ...(event === undefined ? {} : { event })
  };
}
