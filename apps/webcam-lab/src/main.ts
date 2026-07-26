import { LANDMARKS, type TargetPayload } from "@octarget/core";
import { decodeRectifiedTarget, type RectifiedDecodeResult } from "@octarget/decoder";
import { detectClassicalTargets, type LandmarkObservation } from "@octarget/detector";
import { polygonArea, projectPoint, type Homography, type Point2D } from "@octarget/geometry";
import {
  createGuidanceSession,
  createScanSession,
  type GuidanceObservation,
  type GuidanceSession,
  type GuidanceUpdate,
  type ScanSession,
  type ScanUpdate
} from "@octarget/tracking";
import { rectifyFromCorrespondences, selectRectificationSize } from "@octarget/vision";

const video = element<HTMLVideoElement>("video");
const frameCanvas = element<HTMLCanvasElement>("frame");
const overlayCanvas = element<HTMLCanvasElement>("overlay");
const rectifiedCanvas = element<HTMLCanvasElement>("rectified");
const cameraSelect = element<HTMLSelectElement>("camera");
const status = element<HTMLParagraphElement>("status");
const scanStatus = element<HTMLParagraphElement>("scan-status");
const resultOutput = element<HTMLPreElement>("result");
const instruction = element<HTMLParagraphElement>("corner-instruction");
const startButton = element<HTMLButtonElement>("start");
const scanTargetButton = element<HTMLButtonElement>("scan-target");
const captureButton = element<HTMLButtonElement>("capture");
const autoDetectButton = element<HTMLButtonElement>("auto-detect");
const stopButton = element<HTMLButtonElement>("stop");
const resetButton = element<HTMLButtonElement>("reset-points");
const rectifyButton = element<HTMLButtonElement>("rectify");
const downloadFrameButton = element<HTMLButtonElement>("download-frame");
const downloadReportButton = element<HTMLButtonElement>("download-report");
const downloadBatchReportButton = element<HTMLButtonElement>("download-batch-report");
const imageInput = element<HTMLInputElement>("image-file");
const batchStatisticsOutput = element<HTMLPreElement>("batch-statistics");

let stream: MediaStream | undefined;
let corners: Point2D[] = [];
let lastResult: RectifiedDecodeResult | undefined;
let lastElapsedMs: number | undefined;
let lastTargetSize: { readonly width: number; readonly height: number } | undefined;
let captureSource: CaptureSource | undefined;
let liveLandmarks: readonly LandmarkObservation[] = [];
let liveScanTimer: number | undefined;
let liveScanActive = false;
let scanInProgress = false;
const liveAnalysisCanvas = document.createElement("canvas");
const liveDecodeCanvas = document.createElement("canvas");
let scanSession: ScanSession | undefined;
let guidanceSession: GuidanceSession | undefined;
let activeGuidanceTrackId: number | undefined;
let identificationInProgress = false;
let nextIdentificationAt = 0;
let fullScanActive = false;
let queuedPhotoFiles: readonly File[] = [];
let batchPhotoResults: readonly BatchPhotoResult[] = [];
const landmarkIndices = [0, 1, 2, 3, 4, 5] as const;
const selectedLandmarks = landmarkIndices.map((index) => requiredAt(LANDMARKS, index));
const canonicalLandmarks = selectedLandmarks.map(({ center }) => center);
const MINIMUM_RECOMMENDED_TARGET_PIXELS = 180;
const MAXIMUM_IMAGE_DIMENSION = 4096;
const LIVE_GUIDANCE_INTERVAL_MS = 100;
const IDENTIFICATION_INTERVAL_MS = 250;

type CaptureSource =
  | { readonly kind: "camera"; readonly label: string }
  | {
      readonly kind: "image-file";
      readonly name: string;
      readonly mediaType: string;
      readonly originalWidth: number;
      readonly originalHeight: number;
    };

type ScanBadgeTone = "idle" | "searching" | "approach" | "confirming" | "identified" | "error";

interface BatchPhotoResult {
  readonly file: {
    readonly name: string;
    readonly path: null;
    readonly mediaType: string;
    readonly bytes: number;
  };
  readonly image?: {
    readonly originalWidth: number;
    readonly originalHeight: number;
    readonly processedWidth: number;
    readonly processedHeight: number;
    readonly downscaled: boolean;
  };
  readonly detection: {
    readonly found: boolean;
    readonly confidence?: number;
    readonly landmarksFound: number;
    readonly analysisScope?: "full-frame" | "candidate-region";
    readonly analysisScale?: number;
    readonly refinementRegionsTried?: number;
  };
  readonly rectificationSize?: number;
  readonly estimatedTargetPixels?: { readonly width: number; readonly height: number };
  readonly decode?: RectifiedDecodeResult["decode"];
  readonly sampling?: RectifiedDecodeResult["sampling"]["diagnostics"];
  readonly timingsMs: {
    readonly load: number;
    readonly detect: number;
    readonly rectify: number;
    readonly decode: number;
    readonly total: number;
  };
  readonly error?: string;
}

startButton.addEventListener("click", () => void startCamera());
scanTargetButton.addEventListener("click", () => void toggleFullScan());
stopButton.addEventListener("click", stopCamera);
captureButton.addEventListener("click", captureFrame);
autoDetectButton.addEventListener("click", detectFrozenFrame);
resetButton.addEventListener("click", resetPoints);
rectifyButton.addEventListener("click", rectifyAndDecode);
cameraSelect.addEventListener("change", () => {
  if (stream !== undefined) void startCamera();
});
overlayCanvas.addEventListener("pointerdown", selectCorner);
downloadFrameButton.addEventListener("click", downloadFrame);
downloadReportButton.addEventListener("click", downloadReport);
downloadBatchReportButton.addEventListener("click", downloadBatchReport);
imageInput.addEventListener("change", () => void handleImageSelection());
window.addEventListener("beforeunload", stopCamera);

async function startCamera(): Promise<void> {
  try {
    stopTracks();
    status.textContent = "Requesting camera permission…";
    setScanBadge("Permission", "searching");
    const selected = cameraSelect.value;
    stream = await navigator.mediaDevices.getUserMedia({
      video: {
        ...(selected === "" ? {} : { deviceId: { exact: selected } }),
        width: { ideal: 1920 },
        height: { ideal: 1080 }
      },
      audio: false
    });
    video.srcObject = stream;
    await video.play();
    video.hidden = false;
    frameCanvas.hidden = true;
    captureButton.disabled = false;
    autoDetectButton.disabled = true;
    stopButton.disabled = false;
    startButton.textContent = "Restart camera";
    prepareLiveOverlay();
    startLiveScan();
    status.textContent = `Live camera: ${video.videoWidth} × ${video.videoHeight}. Scanning for the complete target constellation…`;
    setScanBadge("Searching", "searching");
    await refreshCameraList();
  } catch (error) {
    status.textContent = explainCameraError(error);
    setScanBadge("Camera error", "error");
    stopTracks();
  }
}

async function toggleFullScan(): Promise<void> {
  if (fullScanActive) {
    stopFullScan("Scan cancelled.");
    return;
  }
  scanSession = createScanSession();
  guidanceSession = createGuidanceSession();
  activeGuidanceTrackId = undefined;
  nextIdentificationAt = 0;
  fullScanActive = true;
  liveLandmarks = [];
  drawOverlay();
  scanTargetButton.textContent = "Cancel scan";
  if (stream === undefined || video.hidden) {
    await startCamera();
  }
  if (stream === undefined) {
    stopFullScan();
    return;
  }
  if (!shouldContinueLiveScan()) startLiveScan();
  status.textContent = "Scanning for an OCTarget. Keep the complete constellation in view.";
  setScanBadge("Searching", "searching");
}

function stopFullScan(message?: string): void {
  fullScanActive = false;
  identificationInProgress = false;
  activeGuidanceTrackId = undefined;
  nextIdentificationAt = 0;
  scanTargetButton.textContent = "Scan OCTarget";
  if (message !== undefined) {
    status.textContent = message;
    setScanBadge("Ready", "idle");
  }
}

async function refreshCameraList(): Promise<void> {
  const devices = (await navigator.mediaDevices.enumerateDevices()).filter(
    (device) => device.kind === "videoinput"
  );
  const current = cameraSelect.value;
  cameraSelect.replaceChildren(new Option("Default camera", ""));
  devices.forEach((device, index) => {
    cameraSelect.add(new Option(device.label || `Camera ${index + 1}`, device.deviceId));
  });
  if (Array.from(cameraSelect.options).some((option) => option.value === current)) {
    cameraSelect.value = current;
  }
}

function captureFrame(): void {
  if (video.videoWidth === 0 || video.videoHeight === 0) {
    status.textContent = "The camera has not produced a frame yet.";
    setScanBadge("Waiting", "idle");
    return;
  }
  captureSource = {
    kind: "camera",
    label: stream?.getVideoTracks()[0]?.label ?? cameraSelect.selectedOptions[0]?.text ?? "unknown"
  };
  prepareFrozenFrame(video.videoWidth, video.videoHeight, (context) => {
    context.drawImage(video, 0, 0);
  });
  video.hidden = true;
  stopLiveScan();
  stopFullScan();
  autoDetectButton.disabled = false;
  status.textContent =
    "Frame frozen. Detect automatically or select the upper-left bullseye first.";
  setScanBadge("Frame ready", "idle");
}

async function handleImageSelection(): Promise<void> {
  const files = Array.from(imageInput.files ?? []);
  imageInput.value = "";
  if (files.length === 0) return;
  if (files.length > 1) {
    queuedPhotoFiles = files;
    batchPhotoResults = [];
    downloadBatchReportButton.disabled = true;
    autoDetectButton.disabled = false;
    status.textContent = `${files.length} photos queued. Select Detect and decode frame to test them sequentially.`;
    setScanBadge("Batch ready", "idle");
    renderBatchStatistics();
    return;
  }
  await loadImageFile(requiredAt(files, 0));
}

async function loadImageFile(file: File): Promise<void> {
  status.textContent = `Loading ${file.name}…`;
  setScanBadge("Loading", "searching");
  try {
    const decoded = await decodeBrowserImage(file);
    const scale = Math.min(1, MAXIMUM_IMAGE_DIMENSION / Math.max(decoded.width, decoded.height));
    const width = Math.max(1, Math.round(decoded.width * scale));
    const height = Math.max(1, Math.round(decoded.height * scale));
    stopLiveScan();
    stopFullScan();
    stopTracks();
    video.srcObject = null;
    captureButton.disabled = true;
    autoDetectButton.disabled = false;
    stopButton.disabled = true;
    startButton.textContent = "Start camera";
    prepareFrozenFrame(width, height, (context) => {
      context.drawImage(decoded.source, 0, 0, width, height);
    });
    decoded.dispose();
    video.hidden = true;
    captureSource = {
      kind: "image-file",
      name: file.name,
      mediaType: file.type || "application/octet-stream",
      originalWidth: decoded.width,
      originalHeight: decoded.height
    };
    status.textContent = `Photo loaded at ${width} × ${height}${scale < 1 ? ` (downscaled from ${decoded.width} × ${decoded.height})` : ""}. Detect automatically or select landmark 0 manually.`;
    setScanBadge("Photo ready", "idle");
  } catch (error) {
    status.textContent = `Unable to load photo: ${error instanceof Error ? error.message : String(error)}`;
    setScanBadge("Load error", "error");
  }
}

function prepareFrozenFrame(
  width: number,
  height: number,
  draw: (context: CanvasRenderingContext2D) => void
): void {
  frameCanvas.width = width;
  frameCanvas.height = height;
  overlayCanvas.width = width;
  overlayCanvas.height = height;
  const context = frameCanvas.getContext("2d", { willReadFrequently: true });
  if (context === null) throw new Error("2D canvas is unavailable");
  draw(context);
  frameCanvas.hidden = false;
  corners = [];
  liveLandmarks = [];
  lastResult = undefined;
  lastElapsedMs = undefined;
  lastTargetSize = undefined;
  drawOverlay();
  updateCornerState();
  resetButton.disabled = false;
  downloadFrameButton.disabled = false;
  downloadReportButton.disabled = true;
}

function selectCorner(event: PointerEvent): void {
  if (frameCanvas.hidden || corners.length >= landmarkIndices.length) return;
  const bounds = overlayCanvas.getBoundingClientRect();
  corners.push({
    x: ((event.clientX - bounds.left) / bounds.width) * overlayCanvas.width,
    y: ((event.clientY - bounds.top) / bounds.height) * overlayCanvas.height
  });
  drawOverlay();
  updateCornerState();
}

function drawOverlay(): void {
  const context = overlayCanvas.getContext("2d");
  if (context === null) return;
  context.clearRect(0, 0, overlayCanvas.width, overlayCanvas.height);
  const visiblePoints = frameCanvas.hidden ? liveLandmarks.map(({ point }) => point) : corners;
  if (visiblePoints.length > 1) {
    context.beginPath();
    context.moveTo(visiblePoints[0]?.x ?? 0, visiblePoints[0]?.y ?? 0);
    visiblePoints.slice(1).forEach((point) => context.lineTo(point.x, point.y));
    if (visiblePoints.length === landmarkIndices.length) context.closePath();
    context.strokeStyle = "#ffb52b";
    context.lineWidth = Math.max(3, overlayCanvas.width / 400);
    context.stroke();
  }
  visiblePoints.forEach((point, index) => {
    const radius = Math.max(14, overlayCanvas.width / 55);
    context.beginPath();
    context.arc(point.x, point.y, radius, 0, Math.PI * 2);
    context.fillStyle = "#173f29";
    context.fill();
    context.strokeStyle = "#fff";
    context.lineWidth = 3;
    context.stroke();
    context.fillStyle = "#fff";
    context.font = `bold ${Math.round(radius * 1.15)}px system-ui`;
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(String(index + 1), point.x, point.y);
  });
}

function prepareLiveOverlay(): void {
  overlayCanvas.width = video.videoWidth;
  overlayCanvas.height = video.videoHeight;
  liveLandmarks = [];
  drawOverlay();
}

function startLiveScan(): void {
  stopLiveScan();
  liveScanActive = true;
  const scan = (): void => {
    if (!liveScanActive) return;
    if (video.hidden || video.videoWidth === 0 || video.videoHeight === 0) return;
    if (!scanInProgress) {
      scanInProgress = true;
      try {
        scanLiveFrame();
      } finally {
        scanInProgress = false;
      }
    }
    if (shouldContinueLiveScan()) {
      liveScanTimer = window.setTimeout(scan, LIVE_GUIDANCE_INTERVAL_MS);
    }
  };
  scan();
}

function stopLiveScan(): void {
  liveScanActive = false;
  if (liveScanTimer !== undefined) window.clearTimeout(liveScanTimer);
  liveScanTimer = undefined;
  scanInProgress = false;
  liveLandmarks = [];
}

function shouldContinueLiveScan(): boolean {
  return liveScanActive;
}

function scanLiveFrame(): void {
  const scale = Math.min(1, 960 / Math.max(video.videoWidth, video.videoHeight));
  const width = Math.max(2, Math.round(video.videoWidth * scale));
  const height = Math.max(2, Math.round(video.videoHeight * scale));
  liveAnalysisCanvas.width = width;
  liveAnalysisCanvas.height = height;
  const context = liveAnalysisCanvas.getContext("2d", { willReadFrequently: true });
  if (context === null) return;
  context.drawImage(video, 0, 0, width, height);
  const image = context.getImageData(0, 0, width, height);
  const detection = detectClassicalTargets({
    width,
    height,
    format: "rgba8",
    data: image.data
  })[0];
  if (detection === undefined) {
    if (liveLandmarks.length !== 0) {
      liveLandmarks = [];
      drawOverlay();
    }
    if (fullScanActive && scanSession !== undefined) {
      const guidance = guidanceSession?.observe(undefined);
      if (guidance?.phase === "lost") applyGuidanceUpdate(guidance);
      const update = scanSession.observe({});
      if (update.phase === "lost") {
        status.textContent = "Target lost. Continue scanning.";
        setScanBadge("Searching", "searching");
      }
    }
    return;
  }
  liveLandmarks = detection.landmarks.map((landmark) => ({
    ...landmark,
    point: { x: landmark.point.x / scale, y: landmark.point.y / scale },
    scale: landmark.scale / scale
  }));
  drawOverlay();
  if (fullScanActive && scanSession !== undefined && guidanceSession !== undefined) {
    const guidance = guidanceSession.observe(
      guidanceObservation(liveLandmarks, video.videoWidth, video.videoHeight, detection.confidence)
    );
    if (guidance.event?.type === "target-acquired") scanSession = createScanSession();
    activeGuidanceTrackId = guidance.trackId;
    applyGuidanceUpdate(guidance);
    scheduleIdentification(
      detection.confidence,
      guidance.trackId,
      liveLandmarks.map(({ point }) => point)
    );
    return;
  }
  status.textContent = `Target constellation found (${Math.round(detection.confidence * 100)}% confidence). Move closer while keeping all six landmarks visible.`;
  setScanBadge("Candidate", "approach");
}

function scheduleIdentification(
  detectionConfidence: number,
  trackId: number,
  sourcePoints: readonly Point2D[]
): void {
  const now = performance.now();
  if (identificationInProgress || now < nextIdentificationAt) return;
  identificationInProgress = true;
  nextIdentificationAt = now + IDENTIFICATION_INTERVAL_MS;
  window.setTimeout(() => {
    try {
      processFullScanFrame(detectionConfidence, trackId, sourcePoints);
    } finally {
      identificationInProgress = false;
    }
  }, 0);
}

function processFullScanFrame(
  detectionConfidence: number,
  trackId: number,
  sourcePoints: readonly Point2D[]
): void {
  if (
    scanSession === undefined ||
    trackId !== activeGuidanceTrackId ||
    video.videoWidth === 0 ||
    video.videoHeight === 0
  ) {
    return;
  }
  liveDecodeCanvas.width = video.videoWidth;
  liveDecodeCanvas.height = video.videoHeight;
  const context = liveDecodeCanvas.getContext("2d", { willReadFrequently: true });
  if (context === null) return;
  context.drawImage(video, 0, 0);
  const pixels = context.getImageData(0, 0, liveDecodeCanvas.width, liveDecodeCanvas.height);
  try {
    const rectificationSize = selectRectificationSize("adaptive", sourcePoints, canonicalLandmarks);
    const rectified = rectifyFromCorrespondences(
      { width: pixels.width, height: pixels.height, format: "rgba8", data: pixels.data },
      sourcePoints,
      canonicalLandmarks,
      { width: rectificationSize, height: rectificationSize }
    );
    const result = decodeRectifiedTarget(rectified.image);
    const targetSize = estimateTargetSize(rectified.rectifiedToSource, rectificationSize);
    renderRectified(rectified.image);
    lastResult = result;
    lastTargetSize = targetSize;
    lastElapsedMs = undefined;
    const update = scanSession.observe({
      detectionConfidence,
      targetWidthPixels: Math.min(targetSize.width, targetSize.height),
      samples: result.sampling.samples,
      meanSampleConfidence: result.sampling.diagnostics.meanConfidence,
      outlineContrast: result.sampling.diagnostics.outlineContrast
    });
    resultOutput.textContent = stringify({
      scan: update,
      frame: { width: pixels.width, height: pixels.height },
      estimatedTargetPixels: {
        width: rounded(targetSize.width),
        height: rounded(targetSize.height)
      },
      sampling: result.sampling.diagnostics
    });
    applyScanUpdate(update);
  } catch (error) {
    status.textContent = error instanceof Error ? error.message : String(error);
    setScanBadge("Scan error", "error");
  }
}

function guidanceObservation(
  landmarks: readonly LandmarkObservation[],
  frameWidth: number,
  frameHeight: number,
  detectionConfidence: number
): GuidanceObservation {
  const coordinates = landmarks.map(({ point }) => point);
  const minimumX = Math.min(...coordinates.map((point) => point.x));
  const maximumX = Math.max(...coordinates.map((point) => point.x));
  const minimumY = Math.min(...coordinates.map((point) => point.y));
  const maximumY = Math.max(...coordinates.map((point) => point.y));
  const targetWidthPixels = Math.max(maximumX - minimumX, maximumY - minimumY);
  return {
    centerX: (minimumX + maximumX) / 2 / frameWidth,
    centerY: (minimumY + maximumY) / 2 / frameHeight,
    targetWidthPixels,
    targetWidthFraction: targetWidthPixels / frameWidth,
    detectionConfidence
  };
}

function applyGuidanceUpdate(update: GuidanceUpdate): void {
  if (update.phase === "lost") {
    status.textContent = "Target lost. Continue scanning.";
    setScanBadge("Searching", "searching");
    return;
  }
  if (update.phase !== "guiding" || update.direction === undefined) return;
  const direction = update.direction === "center" ? "centered" : `on the ${update.direction}`;
  status.textContent = `Target ${direction} (${Math.round(update.targetWidthPixels ?? 0)} px). Identifying in the background…`;
  setScanBadge("Guiding", "confirming");
}

function applyScanUpdate(update: ScanUpdate): void {
  if (update.event?.type === "approach") {
    const width = Math.round(update.event.targetWidthPixels);
    status.textContent =
      update.event.reason === "undersampled"
        ? `Target found at ${width} px. Move closer while keeping it in view.`
        : "Target found, but its identity is not confirmed yet. Hold steady or move closer.";
    setScanBadge("Approach", "approach");
    return;
  }
  if (update.event?.type === "identified") {
    status.textContent =
      update.event.evidenceFrames === 1
        ? `Target identified from one high-quality frame: ${payloadLabel(update.event.payload)}.`
        : `Target identified after ${update.event.evidenceFrames} frames: ${payloadLabel(update.event.payload)}.`;
    setScanBadge("Identified", "identified");
    stopFullScan();
    stopLiveScan();
    return;
  }
  if (update.phase === "confirming") {
    status.textContent = `Target found. Confirming identity from ${update.evidenceFrames} frames…`;
    setScanBadge("Confirming", "confirming");
  } else if (update.phase === "approach") {
    status.textContent = "Target found. Move closer while keeping it in view.";
    setScanBadge("Approach", "approach");
  }
}

function estimateTargetSize(
  rectifiedToSource: Homography,
  rectificationSize: number
): {
  readonly width: number;
  readonly height: number;
} {
  const targetCorners = [
    projectPoint(rectifiedToSource, { x: 0, y: 0 }),
    projectPoint(rectifiedToSource, { x: rectificationSize - 1, y: 0 }),
    projectPoint(rectifiedToSource, { x: rectificationSize - 1, y: rectificationSize - 1 }),
    projectPoint(rectifiedToSource, { x: 0, y: rectificationSize - 1 })
  ];
  return {
    width:
      (distance(requiredAt(targetCorners, 0), requiredAt(targetCorners, 1)) +
        distance(requiredAt(targetCorners, 3), requiredAt(targetCorners, 2))) /
      2,
    height:
      (distance(requiredAt(targetCorners, 0), requiredAt(targetCorners, 3)) +
        distance(requiredAt(targetCorners, 1), requiredAt(targetCorners, 2))) /
      2
  };
}

function renderRectified(image: {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8Array | Uint8ClampedArray;
}): void {
  const outputContext = rectifiedCanvas.getContext("2d");
  if (outputContext === null) throw new Error("2D canvas is unavailable");
  outputContext.putImageData(
    new ImageData(Uint8ClampedArray.from(image.data), image.width, image.height),
    0,
    0
  );
}

function payloadLabel(payload: TargetPayload): string {
  return `ID ${payload.major}:${payload.minor.toString()}`;
}

function detectFrozenFrame(): void {
  if (queuedPhotoFiles.length > 0) {
    void runQueuedPhotoBatch();
    return;
  }
  if (frameCanvas.hidden) return;
  const context = frameCanvas.getContext("2d", { willReadFrequently: true });
  if (context === null) throw new Error("2D canvas is unavailable");
  const pixels = context.getImageData(0, 0, frameCanvas.width, frameCanvas.height);
  const detection = detectClassicalTargets({
    width: pixels.width,
    height: pixels.height,
    format: "rgba8",
    data: pixels.data
  })[0];
  if (detection === undefined) {
    status.textContent =
      "No complete target constellation was found automatically. Improve framing or use manual landmark selection.";
    setScanBadge("Not found", "error");
    return;
  }
  corners = detection.landmarks
    .slice()
    .sort((left, right) => left.index - right.index)
    .map(({ point }) => point);
  drawOverlay();
  updateCornerState();
  status.textContent = `Constellation detected automatically (${Math.round(detection.confidence * 100)}% confidence). Decoding the rectified frame…`;
  setScanBadge("Decoding", "confirming");
  rectifyAndDecode();
}

function updateCornerState(): void {
  const names = [
    "landmark 0 upper-left bullseye",
    "landmark 1 upper-right bullseye",
    "landmark 2 right bullseye",
    "landmark 3 lower-right bullseye",
    "landmark 4 lower-left bullseye",
    "landmark 5 left bullseye"
  ];
  if (corners.length < landmarkIndices.length) {
    instruction.textContent = `Select ${names[corners.length]}.`;
    rectifyButton.disabled = true;
    return;
  }
  const valid = Math.abs(polygonArea(corners)) > 1;
  instruction.textContent = valid
    ? "Six bullseye anchor centers selected. Overdetermined rectification is ready."
    : "The selected landmarks are degenerate. Reset and select them in the stated order.";
  rectifyButton.disabled = !valid;
}

function resetPoints(): void {
  corners = [];
  lastResult = undefined;
  lastElapsedMs = undefined;
  lastTargetSize = undefined;
  drawOverlay();
  updateCornerState();
  resultOutput.textContent = "No decoding attempt yet.";
  downloadReportButton.disabled = true;
}

function rectifyAndDecode(): void {
  if (corners.length !== landmarkIndices.length || Math.abs(polygonArea(corners)) <= 1) return;
  const context = frameCanvas.getContext("2d", { willReadFrequently: true });
  if (context === null) throw new Error("2D canvas is unavailable");
  const pixels = context.getImageData(0, 0, frameCanvas.width, frameCanvas.height);
  const startedAt = performance.now();
  try {
    const rectificationSize = selectRectificationSize("adaptive", corners, canonicalLandmarks);
    const rectified = rectifyFromCorrespondences(
      {
        width: pixels.width,
        height: pixels.height,
        format: "rgba8",
        data: pixels.data
      },
      corners,
      canonicalLandmarks,
      { width: rectificationSize, height: rectificationSize }
    );
    lastResult = decodeRectifiedTarget(rectified.image);
    lastElapsedMs = performance.now() - startedAt;
    const targetCorners = [
      projectPoint(rectified.rectifiedToSource, { x: 0, y: 0 }),
      projectPoint(rectified.rectifiedToSource, { x: rectificationSize - 1, y: 0 }),
      projectPoint(rectified.rectifiedToSource, {
        x: rectificationSize - 1,
        y: rectificationSize - 1
      }),
      projectPoint(rectified.rectifiedToSource, { x: 0, y: rectificationSize - 1 })
    ];
    lastTargetSize = {
      width:
        (distance(requiredAt(targetCorners, 0), requiredAt(targetCorners, 1)) +
          distance(requiredAt(targetCorners, 3), requiredAt(targetCorners, 2))) /
        2,
      height:
        (distance(requiredAt(targetCorners, 0), requiredAt(targetCorners, 3)) +
          distance(requiredAt(targetCorners, 1), requiredAt(targetCorners, 2))) /
        2
    };
    const outputContext = rectifiedCanvas.getContext("2d");
    if (outputContext === null) throw new Error("2D canvas is unavailable");
    outputContext.putImageData(
      new ImageData(
        Uint8ClampedArray.from(rectified.image.data),
        rectified.image.width,
        rectified.image.height
      ),
      0,
      0
    );
    resultOutput.textContent = stringify({
      acquisitionState: lastResult.decode.ok ? "identified" : "approach",
      elapsedMs: rounded(lastElapsedMs),
      frame: { width: frameCanvas.width, height: frameCanvas.height },
      estimatedTargetPixels: {
        width: rounded(lastTargetSize.width),
        height: rounded(lastTargetSize.height)
      },
      landmarkPolygonAreaPixels: rounded(Math.abs(polygonArea(corners))),
      decode: lastResult.decode,
      sampling: lastResult.sampling.diagnostics
    });
    const targetIsUndersampled =
      Math.min(lastTargetSize.width, lastTargetSize.height) < MINIMUM_RECOMMENDED_TARGET_PIXELS;
    status.textContent = lastResult.decode.ok
      ? targetIsUndersampled
        ? `Target decoded, but it is only ${Math.round(Math.min(lastTargetSize.width, lastTargetSize.height))} px wide. Capture a larger target for a repeatable result.`
        : "Target decoded. Download the frame or report if you want to keep this result."
      : `Target acquired at ${Math.round(Math.min(lastTargetSize.width, lastTargetSize.height))} px, but not identified yet. Move closer while keeping it in focus (${lastResult.decode.error.code}).`;
    setScanBadge(
      lastResult.decode.ok ? "Identified" : "Approach",
      lastResult.decode.ok ? "identified" : "approach"
    );
    downloadReportButton.disabled = false;
  } catch (error) {
    status.textContent = error instanceof Error ? error.message : String(error);
    setScanBadge("Decode error", "error");
  }
}

function stopCamera(): void {
  stopLiveScan();
  stopFullScan();
  stopTracks();
  video.srcObject = null;
  captureButton.disabled = true;
  autoDetectButton.disabled = true;
  stopButton.disabled = true;
  startButton.textContent = "Start camera";
  status.textContent = "Camera stopped.";
  setScanBadge("Stopped", "idle");
}

function setScanBadge(label: string, tone: ScanBadgeTone): void {
  scanStatus.textContent = label;
  scanStatus.dataset["tone"] = tone;
}

function stopTracks(): void {
  stream?.getTracks().forEach((track) => track.stop());
  stream = undefined;
}

function downloadFrame(): void {
  frameCanvas.toBlob((blob) => {
    if (blob !== null) downloadBlob(blob, "octarget-webcam-frame.png");
  }, "image/png");
}

function downloadReport(): void {
  if (lastResult === undefined) return;
  const report = {
    schema: "octarget-webcam-test-v3",
    acquisitionState: lastResult.decode.ok ? "identified" : "approach",
    source: {
      ...captureSource,
      frameWidth: frameCanvas.width,
      frameHeight: frameCanvas.height
    },
    manualLandmarks: corners.map((point, selectionIndex) => ({
      index: landmarkIndices[selectionIndex],
      point
    })),
    estimatedTargetPixels: lastTargetSize,
    landmarkPolygonAreaPixels: Math.abs(polygonArea(corners)),
    elapsedMs: lastElapsedMs,
    decode: lastResult.decode,
    sampling: lastResult.sampling.diagnostics
  };
  downloadBlob(
    new Blob([`${stringify(report)}\n`], { type: "application/json" }),
    "octarget-webcam-report.json"
  );
}

async function runQueuedPhotoBatch(): Promise<void> {
  const files = queuedPhotoFiles;
  queuedPhotoFiles = [];
  batchPhotoResults = [];
  autoDetectButton.disabled = true;
  downloadBatchReportButton.disabled = true;
  for (const [index, file] of files.entries()) {
    status.textContent = `Testing photo ${index + 1} of ${files.length}: ${file.name}`;
    setScanBadge("Batch testing", "confirming");
    const result = await testPhotoFile(file);
    batchPhotoResults = [...batchPhotoResults, result];
    renderBatchStatistics();
    await yieldToBrowser();
  }
  const identified = batchPhotoResults.filter((result) => result.decode?.ok === true).length;
  status.textContent = `Batch complete: ${identified} of ${files.length} photos decoded.`;
  setScanBadge(
    identified > 0 ? "Batch complete" : "Batch failed",
    identified > 0 ? "identified" : "error"
  );
  downloadBatchReportButton.disabled = batchPhotoResults.length === 0;
}

async function testPhotoFile(file: File): Promise<BatchPhotoResult> {
  const startedAt = performance.now();
  const base = {
    file: {
      name: file.name,
      path: null,
      mediaType: file.type || "application/octet-stream",
      bytes: file.size
    }
  };
  let loadMs = 0;
  let detectMs = 0;
  let rectifyMs = 0;
  let decodeMs = 0;
  try {
    const loadStartedAt = performance.now();
    const decodedImage = await decodeBrowserImage(file);
    loadMs = performance.now() - loadStartedAt;
    try {
      const scale = Math.min(
        1,
        MAXIMUM_IMAGE_DIMENSION / Math.max(decodedImage.width, decodedImage.height)
      );
      const width = Math.max(1, Math.round(decodedImage.width * scale));
      const height = Math.max(1, Math.round(decodedImage.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (context === null) throw new Error("2D canvas is unavailable");
      context.drawImage(decodedImage.source, 0, 0, width, height);
      const pixels = context.getImageData(0, 0, width, height);
      const image = {
        originalWidth: decodedImage.width,
        originalHeight: decodedImage.height,
        processedWidth: width,
        processedHeight: height,
        downscaled: scale < 1
      };
      const detectStartedAt = performance.now();
      const detection = detectClassicalTargets({
        width: pixels.width,
        height: pixels.height,
        format: "rgba8",
        data: pixels.data
      })[0];
      detectMs = performance.now() - detectStartedAt;
      if (detection === undefined) {
        return {
          ...base,
          image,
          detection: { found: false, landmarksFound: 0 },
          timingsMs: batchTimings(startedAt, loadMs, detectMs, rectifyMs, decodeMs)
        };
      }
      const sourcePoints = detection.landmarks
        .slice()
        .sort((left, right) => left.index - right.index)
        .map(({ point }) => point);
      const rectificationSize = selectRectificationSize(
        "adaptive",
        sourcePoints,
        canonicalLandmarks
      );
      const rectifyStartedAt = performance.now();
      const rectified = rectifyFromCorrespondences(
        { width: pixels.width, height: pixels.height, format: "rgba8", data: pixels.data },
        sourcePoints,
        canonicalLandmarks,
        { width: rectificationSize, height: rectificationSize }
      );
      rectifyMs = performance.now() - rectifyStartedAt;
      const decodeStartedAt = performance.now();
      const result = decodeRectifiedTarget(rectified.image);
      decodeMs = performance.now() - decodeStartedAt;
      return {
        ...base,
        image,
        detection: {
          found: true,
          confidence: rounded(detection.confidence),
          landmarksFound: detection.landmarks.length,
          analysisScope: detection.analysisScope,
          analysisScale: rounded(detection.analysisScale),
          refinementRegionsTried: detection.refinementRegionsTried
        },
        rectificationSize,
        estimatedTargetPixels: roundTargetSize(
          estimateTargetSize(rectified.rectifiedToSource, rectificationSize)
        ),
        decode: result.decode,
        sampling: result.sampling.diagnostics,
        timingsMs: batchTimings(startedAt, loadMs, detectMs, rectifyMs, decodeMs)
      };
    } finally {
      decodedImage.dispose();
    }
  } catch (error) {
    return {
      ...base,
      detection: { found: false, landmarksFound: 0 },
      timingsMs: batchTimings(startedAt, loadMs, detectMs, rectifyMs, decodeMs),
      error: error instanceof Error ? error.message : String(error)
    };
  }
}

function batchTimings(
  startedAt: number,
  load: number,
  detect: number,
  rectify: number,
  decode: number
): BatchPhotoResult["timingsMs"] {
  return {
    load: rounded(load),
    detect: rounded(detect),
    rectify: rounded(rectify),
    decode: rounded(decode),
    total: rounded(performance.now() - startedAt)
  };
}

function roundTargetSize(targetSize: { readonly width: number; readonly height: number }): {
  readonly width: number;
  readonly height: number;
} {
  return { width: rounded(targetSize.width), height: rounded(targetSize.height) };
}

function renderBatchStatistics(): void {
  const detected = batchPhotoResults.filter((result) => result.detection.found).length;
  const decoded = batchPhotoResults.filter((result) => result.decode?.ok === true).length;
  batchStatisticsOutput.textContent = stringify({
    schema: "octarget-webcam-batch-test-v3",
    browserFilePaths: "Unavailable by browser privacy policy; file names are recorded below.",
    queued: queuedPhotoFiles.length,
    completed: batchPhotoResults.length,
    detected,
    decoded,
    results: batchPhotoResults
  });
}

function downloadBatchReport(): void {
  if (batchPhotoResults.length === 0) return;
  downloadBlob(
    new Blob([`${batchStatisticsOutput.textContent}\n`], { type: "application/json" }),
    "octarget-webcam-batch-report.json"
  );
}

function yieldToBrowser(): Promise<void> {
  return new Promise((resolve) => window.requestAnimationFrame(() => resolve()));
}

async function decodeBrowserImage(file: File): Promise<{
  readonly source: CanvasImageSource;
  readonly width: number;
  readonly height: number;
  readonly dispose: () => void;
}> {
  if (typeof createImageBitmap === "function") {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    return {
      source: bitmap,
      width: bitmap.width,
      height: bitmap.height,
      dispose: () => bitmap.close()
    };
  }
  const url = URL.createObjectURL(file);
  const image = new Image();
  image.src = url;
  await image.decode();
  return {
    source: image,
    width: image.naturalWidth,
    height: image.naturalHeight,
    dispose: () => URL.revokeObjectURL(url)
  };
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

function explainCameraError(error: unknown): string {
  if (error instanceof DOMException) {
    if (error.name === "NotAllowedError") return "Camera permission was denied.";
    if (error.name === "NotFoundError") return "No browser-visible camera was found.";
    if (error.name === "NotReadableError") return "The camera is busy or unavailable.";
  }
  return error instanceof Error ? error.message : String(error);
}

function stringify(value: unknown): string {
  return JSON.stringify(value, replaceBigInt, 2);
}

function replaceBigInt(_key: string, nested: unknown): unknown {
  return typeof nested === "bigint" ? nested.toString() : nested;
}

function rounded(value: number): number {
  return Math.round(value * 100) / 100;
}

function distance(left: Point2D, right: Point2D): number {
  return Math.hypot(right.x - left.x, right.y - left.y);
}

function requiredAt<T>(values: readonly T[], index: number): T {
  const value = values[index];
  if (value === undefined) throw new RangeError(`Missing value at index ${index}`);
  return value;
}

// The generic captures the expected DOM subtype at each statically known ID.
// eslint-disable-next-line @typescript-eslint/no-unnecessary-type-parameters
function element<T extends HTMLElement>(id: string): T {
  const found = document.getElementById(id);
  if (found === null) throw new Error(`Missing #${id}`);
  return found as T;
}
