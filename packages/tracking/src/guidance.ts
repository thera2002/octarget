import type {
  GuidanceDirection,
  GuidanceObservation,
  GuidanceSession,
  GuidanceSessionOptions,
  GuidanceUpdate
} from "./types.js";

const DEFAULT_MAXIMUM_MISSED_FRAMES = 3;
const DEFAULT_ASSOCIATION_DISTANCE_SCALE = 1.5;
const CENTER_TOLERANCE = 0.12;

/** Creates a low-latency tracker for guidance observations from one camera stream. */
export function createGuidanceSession(options: GuidanceSessionOptions = {}): GuidanceSession {
  const maximumMissedFrames = options.maximumMissedFrames ?? DEFAULT_MAXIMUM_MISSED_FRAMES;
  const associationDistanceScale =
    options.associationDistanceScale ?? DEFAULT_ASSOCIATION_DISTANCE_SCALE;
  if (!Number.isInteger(maximumMissedFrames) || maximumMissedFrames < 1) {
    throw new RangeError("maximumMissedFrames must be a positive integer");
  }
  if (!Number.isFinite(associationDistanceScale) || associationDistanceScale <= 0) {
    throw new RangeError("associationDistanceScale must be greater than zero");
  }

  let trackId = 0;
  let previous: GuidanceObservation | undefined;
  let missedFrames = 0;

  return {
    observe(observation): GuidanceUpdate {
      if (observation === undefined) {
        missedFrames += 1;
        if (previous !== undefined && missedFrames >= maximumMissedFrames) {
          const lostTrackId = trackId;
          previous = undefined;
          return {
            phase: "lost",
            trackId: lostTrackId,
            event: { type: "target-lost", trackId: lostTrackId }
          };
        }
        return previous === undefined ? { phase: "searching", trackId } : update(trackId, previous);
      }

      const acquired =
        previous === undefined || !belongsToTrack(previous, observation, associationDistanceScale);
      if (acquired) trackId += 1;
      previous = observation;
      missedFrames = 0;
      return {
        ...update(trackId, observation),
        ...(acquired ? { event: { type: "target-acquired" as const, trackId } } : {})
      };
    },
    reset(): GuidanceUpdate {
      previous = undefined;
      missedFrames = 0;
      return { phase: "searching", trackId };
    }
  };
}

function belongsToTrack(
  previous: GuidanceObservation,
  current: GuidanceObservation,
  associationDistanceScale: number
): boolean {
  const delta = Math.hypot(current.centerX - previous.centerX, current.centerY - previous.centerY);
  const referenceWidth = Math.max(previous.targetWidthFraction, current.targetWidthFraction);
  return delta <= referenceWidth * associationDistanceScale;
}

function update(trackId: number, observation: GuidanceObservation): GuidanceUpdate {
  return {
    phase: "guiding",
    trackId,
    direction: directionFor(observation.centerX),
    targetWidthPixels: observation.targetWidthPixels,
    detectionConfidence: observation.detectionConfidence
  };
}

function directionFor(centerX: number): GuidanceDirection {
  if (centerX < 0.5 - CENTER_TOLERANCE) return "left";
  if (centerX > 0.5 + CENTER_TOLERANCE) return "right";
  return "center";
}
