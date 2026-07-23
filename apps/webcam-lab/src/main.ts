import { LANDMARKS } from "@octarget/core";
import { decodeRectifiedTarget, type RectifiedDecodeResult } from "@octarget/decoder";
import { detectClassicalTargets, type LandmarkObservation } from "@octarget/detector";
import { polygonArea, projectPoint, type Point2D } from "@octarget/geometry";
import { rectifyFromCorrespondences } from "@octarget/vision";

const video = element<HTMLVideoElement>("video");
const frameCanvas = element<HTMLCanvasElement>("frame");
const overlayCanvas = element<HTMLCanvasElement>("overlay");
const rectifiedCanvas = element<HTMLCanvasElement>("rectified");
const cameraSelect = element<HTMLSelectElement>("camera");
const status = element<HTMLParagraphElement>("status");
const resultOutput = element<HTMLPreElement>("result");
const instruction = element<HTMLParagraphElement>("corner-instruction");
const startButton = element<HTMLButtonElement>("start");
const captureButton = element<HTMLButtonElement>("capture");
const autoDetectButton = element<HTMLButtonElement>("auto-detect");
const stopButton = element<HTMLButtonElement>("stop");
const resetButton = element<HTMLButtonElement>("reset-points");
const rectifyButton = element<HTMLButtonElement>("rectify");
const downloadFrameButton = element<HTMLButtonElement>("download-frame");
const downloadReportButton = element<HTMLButtonElement>("download-report");
const imageInput = element<HTMLInputElement>("image-file");

let stream: MediaStream | undefined;
let corners: Point2D[] = [];
let lastResult: RectifiedDecodeResult | undefined;
let lastElapsedMs: number | undefined;
let lastTargetSize: { readonly width: number; readonly height: number } | undefined;
let captureSource: CaptureSource | undefined;
let liveLandmarks: readonly LandmarkObservation[] = [];
let liveScanTimer: number | undefined;
let scanInProgress = false;
const liveAnalysisCanvas = document.createElement("canvas");
const landmarkIndices = [0, 1, 2, 3, 4, 5] as const;
const selectedLandmarks = landmarkIndices.map((index) => requiredAt(LANDMARKS, index));
const canonicalLandmarks = selectedLandmarks.map(({ center }) => center);
const MINIMUM_RECOMMENDED_TARGET_PIXELS = 700;
const MAXIMUM_IMAGE_DIMENSION = 4096;

type CaptureSource =
  | { readonly kind: "camera"; readonly label: string }
  | {
      readonly kind: "image-file";
      readonly name: string;
      readonly mediaType: string;
      readonly originalWidth: number;
      readonly originalHeight: number;
    };

startButton.addEventListener("click", () => void startCamera());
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
imageInput.addEventListener("change", () => void loadImageFile());
window.addEventListener("beforeunload", stopCamera);

async function startCamera(): Promise<void> {
  try {
    stopTracks();
    status.textContent = "Requesting camera permission…";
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
    await refreshCameraList();
  } catch (error) {
    status.textContent = explainCameraError(error);
    stopTracks();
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
  autoDetectButton.disabled = false;
  status.textContent =
    "Frame frozen. Detect automatically or select the center of landmark 0: the circle.";
}

async function loadImageFile(): Promise<void> {
  const file = imageInput.files?.[0];
  if (file === undefined) return;
  status.textContent = `Loading ${file.name}…`;
  try {
    const decoded = await decodeBrowserImage(file);
    const scale = Math.min(1, MAXIMUM_IMAGE_DIMENSION / Math.max(decoded.width, decoded.height));
    const width = Math.max(1, Math.round(decoded.width * scale));
    const height = Math.max(1, Math.round(decoded.height * scale));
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
  } catch (error) {
    status.textContent = `Unable to load photo: ${error instanceof Error ? error.message : String(error)}`;
  } finally {
    imageInput.value = "";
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
  const scan = (): void => {
    if (video.hidden || video.videoWidth === 0 || video.videoHeight === 0) return;
    if (!scanInProgress) {
      scanInProgress = true;
      try {
        scanLiveFrame();
      } finally {
        scanInProgress = false;
      }
    }
    liveScanTimer = window.setTimeout(scan, 350);
  };
  scan();
}

function stopLiveScan(): void {
  if (liveScanTimer !== undefined) window.clearTimeout(liveScanTimer);
  liveScanTimer = undefined;
  scanInProgress = false;
  liveLandmarks = [];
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
    return;
  }
  liveLandmarks = detection.landmarks.map((landmark) => ({
    ...landmark,
    point: { x: landmark.point.x / scale, y: landmark.point.y / scale },
    scale: landmark.scale / scale
  }));
  drawOverlay();
  status.textContent = `Target constellation found (${Math.round(detection.confidence * 100)}% confidence). Move closer while keeping all six landmarks visible.`;
}

function detectFrozenFrame(): void {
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
    return;
  }
  corners = detection.landmarks
    .slice()
    .sort((left, right) => left.index - right.index)
    .map(({ point }) => point);
  drawOverlay();
  updateCornerState();
  status.textContent = `Constellation detected automatically (${Math.round(detection.confidence * 100)}% confidence). Decoding the rectified frame…`;
  rectifyAndDecode();
}

function updateCornerState(): void {
  const names = [
    "landmark 0 circle",
    "landmark 1 capsule",
    "landmark 2 rounded triangle",
    "landmark 3 diamond",
    "landmark 4 hexagon",
    "landmark 5 teardrop"
  ];
  if (corners.length < landmarkIndices.length) {
    instruction.textContent = `Select ${names[corners.length]}.`;
    rectifyButton.disabled = true;
    return;
  }
  const valid = Math.abs(polygonArea(corners)) > 1;
  instruction.textContent = valid
    ? "Six semantic landmark centers selected. Overdetermined rectification is ready."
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
    const rectified = rectifyFromCorrespondences(
      {
        width: pixels.width,
        height: pixels.height,
        format: "rgba8",
        data: pixels.data
      },
      corners,
      canonicalLandmarks,
      { width: 800, height: 800 }
    );
    lastResult = decodeRectifiedTarget(rectified.image);
    lastElapsedMs = performance.now() - startedAt;
    const targetCorners = [
      projectPoint(rectified.rectifiedToSource, { x: 0, y: 0 }),
      projectPoint(rectified.rectifiedToSource, { x: 799, y: 0 }),
      projectPoint(rectified.rectifiedToSource, { x: 799, y: 799 }),
      projectPoint(rectified.rectifiedToSource, { x: 0, y: 799 })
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
        : "Target decoded. Record distance and conditions, then download the report if desired."
      : `Target acquired at ${Math.round(Math.min(lastTargetSize.width, lastTargetSize.height))} px, but not identified yet. Move closer while keeping it in focus (${lastResult.decode.error.code}).`;
    downloadReportButton.disabled = false;
  } catch (error) {
    status.textContent = error instanceof Error ? error.message : String(error);
  }
}

function stopCamera(): void {
  stopLiveScan();
  stopTracks();
  video.srcObject = null;
  captureButton.disabled = true;
  autoDetectButton.disabled = true;
  stopButton.disabled = true;
  startButton.textContent = "Start camera";
  status.textContent = "Camera stopped.";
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
    schema: "octarget-webcam-test-v1",
    acquisitionState: lastResult.decode.ok ? "identified" : "approach",
    source: {
      ...captureSource,
      frameWidth: frameCanvas.width,
      frameHeight: frameCanvas.height
    },
    manualLandmarks: corners.map((point, selectionIndex) => ({
      index: landmarkIndices[selectionIndex],
      shape: selectedLandmarks[selectionIndex]?.shape,
      point
    })),
    estimatedTargetPixels: lastTargetSize,
    landmarkPolygonAreaPixels: Math.abs(polygonArea(corners)),
    elapsedMs: lastElapsedMs,
    conditions: {
      distanceCm: optionalNumber(element<HTMLInputElement>("distance").value),
      view: element<HTMLSelectElement>("view").value,
      lighting: element<HTMLSelectElement>("lighting").value,
      notes: element<HTMLTextAreaElement>("notes").value
    },
    decode: lastResult.decode,
    sampling: lastResult.sampling.diagnostics
  };
  downloadBlob(
    new Blob([`${stringify(report)}\n`], { type: "application/json" }),
    "octarget-webcam-report.json"
  );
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

function optionalNumber(value: string): number | undefined {
  if (value.trim() === "") return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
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
