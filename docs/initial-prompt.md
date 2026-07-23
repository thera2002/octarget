You are a senior computer vision engineer, TypeScript architect, machine-learning engineer, and open-source library maintainer.

Design and implement a complete open-source library for generating, detecting, tracking, rectifying, and decoding a new family of passive printed visual targets intended primarily for blind and visually impaired users.

The system must work with ordinary printed targets and standard smartphone cameras. It must not depend on Bluetooth, NFC, active emitters, infrared emitters, beacons, dedicated hardware, or external sensors.

The library must be usable from:

* browser-based JavaScript applications;
* TypeScript web applications;
* Node.js;
* React applications;
* React Native;
* Expo applications;
* Android applications built through Expo Application Services, EAS Build, and related Expo tooling;
* future native Android or iOS applications through well-defined bindings;
* optionally WebAssembly and WebGPU where useful.

The project must prioritize:

* long-distance detection;
* robustness to perspective distortion;
* robustness to defocus blur;
* robustness to motion blur;
* robustness to poor lighting;
* robustness to partial occlusion;
* low false-positive rates;
* efficient real-time execution on smartphones;
* deterministic SVG generation;
* accessibility-oriented camera guidance;
* modular architecture;
* reproducible training and benchmarking;
* clear separation between target generation, detection, geometry estimation, tracking, and payload decoding.

The target design must be as visually and technically distinct as reasonably possible from:

* NaviLens;
* QR Code;
* Data Matrix;
* AprilTag;
* ArUco;
* ChromaTag;
* TopoTag;
* RuneTag;
* LFTag;
* circular concentric marker systems;
* generic square bordered fiducial markers.

Do not imitate the distinctive color-frame approach used by NaviLens.

Do not use:

* a continuous square outer border;
* a CMY or RGB perimeter;
* a QR-like regular square module grid as the primary visual structure;
* three QR-style finder patterns;
* concentric circular rings;
* a simple AprilTag-like black border with an internal binary matrix;
* a layout whose outer detection mechanism is merely a recolored version of an existing marker.

The target must remain a simple passive print that can be exported as SVG.

# 1. Core target concept

Implement a new hierarchical, multiscale visual target provisionally named:

**Open Constellation Target**

Use the short project name:

**OCTarget**

The name is provisional and must be easy to replace throughout the codebase.

The target must be based on an asymmetric planar constellation of large, morphologically different landmarks placed around a separate payload region.

The design should contain three distinct functional levels.

## 1.1 Detection level

The outer constellation must be detectable when the whole target occupies only a small number of pixels.

Use a limited vocabulary of large, blur-resistant, monochrome shapes such as:

* filled circle;
* capsule;
* rounded triangle;
* diamond;
* filled hexagon;
* semicircle;
* thick bar;
* rounded sector;
* teardrop;
* asymmetric blob selected from a constrained vector vocabulary.

The first implementation should use approximately six landmarks.

Each landmark should differ from the others in at least one of these properties:

* shape;
* size;
* orientation;
* distance from the target center;
* local polarity;
* relative placement.

The constellation must:

* have no rotational symmetry;
* have no reflection symmetry;
* avoid a continuous perimeter;
* avoid a uniform regular grid;
* remain distinguishable after strong downsampling;
* remain recognizable after Gaussian blur;
* remain recognizable after motion blur;
* support partial landmark occlusion;
* expose enough geometric information for pose estimation.

The outer constellation is responsible only for:

* target candidate detection;
* coarse scale estimation;
* orientation estimation;
* target identity-family recognition;
* landmark localization;
* geometric rectification;
* blur and confidence estimation.

It must not carry the full user payload.

## 1.2 Geometric level

The detector should estimate six semantically distinct landmarks.

Every landmark must have a stable canonical index:

* landmark 0;
* landmark 1;
* landmark 2;
* landmark 3;
* landmark 4;
* landmark 5.

These landmarks must be sufficient to derive:

* target center;
* orientation;
* homography;
* perspective distortion;
* approximate view angle;
* scale;
* target region;
* occlusion state;
* geometric confidence.

The geometry system must tolerate one or two missing or unreliable landmarks.

Use robust estimation such as:

* RANSAC;
* weighted least squares;
* reprojection error minimization;
* landmark confidence weighting;
* iterative refinement.

At least four valid landmarks should be sufficient to estimate an initial homography.

Five or six landmarks should be used for:

* outlier rejection;
* pose refinement;
* deformation detection;
* confidence estimation.

## 1.3 Payload level

The payload must occupy a separate canonical central region.

Do not implement the payload as a normal QR Code.

Do not make the payload detector depend on the original camera orientation. It must be decoded only after geometric rectification.

The payload region should use a deterministic irregular arrangement of robust visual cells or patches.

Possible cell primitives include:

* filled polygon;
* hollow polygon;
* circle;
* short capsule;
* wedge;
* thick directional bar;
* binary light/dark region;
* two-state or limited multi-state symbol selected from a constrained alphabet.

The first implementation should prefer monochrome binary symbols.

The payload layout should:

* be deterministic;
* be defined in normalized canonical coordinates;
* avoid a regular QR-like square matrix;
* use spatial interleaving;
* support multiple payload capacities;
* support forward compatibility;
* include synchronization information;
* include version information;
* include payload length;
* include payload type;
* include error correction;
* include integrity checking;
* allow uncertain-cell probabilities to be passed into the decoder.

The target must be readable entirely in grayscale.

Color may be explored later as an optional secondary channel, but it must never be required for:

* detection;
* orientation;
* geometric rectification;
* core payload recovery.

# 2. Payload profiles

Implement at least the following payload profiles.

## 2.1 ID profile

Optimized for maximum detection and decoding distance.

Suggested logical fields:

* magic or family identifier;
* format version;
* payload profile;
* namespace identifier;
* 64-bit or configurable identifier;
* integrity code;
* error-correction symbols.

This profile should be the first fully supported profile.

## 2.2 Compact URL profile

Do not directly encode a long URL by default.

Use a compact resolver model.

Examples:

* a resolver identifier plus an object identifier;
* a short namespace plus a compact path;
* an application-specific prefix dictionary;
* a canonical short token.

The decoded result should be convertible into a URL through a resolver registry.

Example conceptual result:

```ts
{
  type: "compact-url",
  resolver: "example",
  identifier: "7F3K9A"
}
```

The application layer may resolve this into:

```text
https://example.org/t/7F3K9A
```

## 2.3 Text profile

Allow UTF-8 text for smaller amounts of data.

Document clearly that payload density reduces maximum decoding distance.

## 2.4 Raw binary profile

Allow arbitrary byte arrays for testing and future extensions.

# 3. Error correction and integrity

Do not invent custom cryptography.

Use established algorithms.

For the initial implementation, evaluate and select between:

* BCH;
* Reed-Solomon;
* a short-block LDPC code;
* another well-established code suitable for probabilistic decoding.

Include:

* CRC-32C or another standard integrity check;
* payload length validation;
* format version validation;
* family identifier validation.

Optionally define a future authenticated profile using Ed25519 signatures, but do not make digital signatures mandatory in the first milestone.

Use spatial interleaving so that physically adjacent cells do not correspond to logically adjacent bits.

The interleaver must:

* be deterministic;
* depend on the format version and profile;
* distribute related symbols across distant regions;
* reduce the impact of scratches, glare, shadows, folds, and localized occlusion.

# 4. SVG target generation

Implement a deterministic TypeScript target encoder and SVG generator.

The same input and options must always produce byte-for-byte stable SVG output, except for explicitly variable metadata such as a timestamp when enabled.

The generator must support:

* normalized coordinate space;
* configurable physical dimensions in millimeters;
* configurable quiet zone;
* target version;
* payload profile;
* error-correction level;
* optional human-readable caption;
* optional target identifier text;
* optional crop marks;
* optional background;
* black-on-white and white-on-black polarity;
* optional print test marks;
* optional metadata;
* SVG string output;
* file output in Node.js;
* Blob output in browsers;
* data URL output;
* React component output if practical.

Do not rely on fonts for machine-readable target geometry.

Any human-readable text must be optional and must not affect decoding.

The machine-readable region must use only vector primitives such as:

* path;
* polygon;
* circle;
* rect;
* group.

Avoid:

* SVG filters;
* raster images;
* masks that behave inconsistently across renderers;
* embedded fonts;
* external resources;
* JavaScript inside SVG.

The SVG root should use:

* explicit width and height in physical units where requested;
* a normalized `viewBox`;
* standard namespaces;
* deterministic element ordering;
* stable numeric formatting;
* sensible precision limits.

Example desired API:

```ts
import { encodeTarget, renderTargetSvg } from "@octarget/core";

const encoded = encodeTarget({
  payload: {
    type: "compact-url",
    resolver: "museum",
    identifier: "object-1234"
  },
  profile: "compact-url",
  errorCorrection: "high"
});

const svg = renderTargetSvg(encoded, {
  physicalWidthMm: 180,
  includeHumanLabel: true,
  label: "Museum object 1234"
});
```

Node.js file output:

```ts
import { writeFile } from "node:fs/promises";

await writeFile("object-1234.svg", svg, "utf8");
```

Provide a CLI:

```bash
octarget encode \
  --profile compact-url \
  --resolver museum \
  --identifier object-1234 \
  --width-mm 180 \
  --ecc high \
  --output object-1234.svg
```

Also support:

```bash
octarget encode \
  --profile text \
  --text "Accessible entrance on the left" \
  --width-mm 200 \
  --output entrance.svg
```

# 5. TypeScript architecture

Create a TypeScript-first monorepo.

Use a workspace-based package manager such as pnpm.

Suggested packages:

```text
packages/
  core/
  geometry/
  svg/
  decoder/
  vision/
  tracking/
  camera-web/
  react/
  react-native/
  expo/
  cli/
  benchmark/
  synthetic-data/
  ml-runtime/
  shared-test-data/

apps/
  web-demo/
  node-cli-demo/
  expo-demo/
  benchmark-dashboard/
  dataset-inspector/

models/
  detector/
  decoder/

training/
  detector/
  decoder/
  synthetic-generator/

docs/
  architecture/
  format-specification/
  accessibility/
  benchmarking/
  training/
  patent-notes/
```

## 5.1 Core package

`@octarget/core`

Responsibilities:

* payload schemas;
* binary serialization;
* versioning;
* error correction;
* interleaving;
* canonical target layout;
* target encoding;
* target decoding from already sampled canonical symbols;
* format validation;
* typed result objects;
* no browser-specific APIs;
* no Node-specific APIs;
* no React dependency.

The core package must be portable and deterministic.

## 5.2 Geometry package

`@octarget/geometry`

Responsibilities:

* canonical landmark definitions;
* homography estimation;
* projective transformations;
* reprojection;
* robust fitting;
* RANSAC;
* confidence calculation;
* coordinate conversion;
* polygon and region utilities;
* optional pose approximation.

Avoid large dependencies if small well-tested implementations are practical.

## 5.3 SVG package

`@octarget/svg`

Responsibilities:

* SVG generation;
* physical size handling;
* target preview rendering;
* human-readable labels;
* crop marks;
* deterministic formatting.

## 5.4 Decoder package

`@octarget/decoder`

Responsibilities:

* rectified payload sampling;
* grayscale normalization;
* local thresholding;
* symbol probability estimation;
* fusion of deterministic and neural symbol estimates;
* error correction;
* CRC validation;
* typed payload output.

The decoder must accept both hard symbols and soft probabilities.

Example:

```ts
interface SampledSymbol {
  index: number;
  probabilityZero: number;
  probabilityOne: number;
  confidence: number;
}
```

## 5.5 Vision package

`@octarget/vision`

Responsibilities:

* image pyramid construction;
* candidate detection;
* landmark extraction;
* classical fallback detection;
* detector model invocation;
* rectification;
* blur estimation;
* candidate filtering;
* false-positive rejection;
* decoding orchestration.

The package should expose a platform-neutral interface over image buffers.

Example:

```ts
interface ImageFrame {
  width: number;
  height: number;
  format: "rgba8" | "rgb8" | "gray8";
  data: Uint8Array | Uint8ClampedArray;
  timestamp?: number;
}
```

## 5.6 Tracking package

`@octarget/tracking`

Responsibilities:

* temporal target tracking;
* landmark smoothing;
* optical-flow integration where available;
* multi-frame evidence accumulation;
* duplicate target suppression;
* detection persistence;
* target loss handling;
* payload probability fusion;
* guidance-state generation.

## 5.7 Web camera package

`@octarget/camera-web`

Responsibilities:

* `getUserMedia`;
* video frame acquisition;
* canvas and OffscreenCanvas integration;
* Web Worker processing;
* frame throttling;
* camera selection;
* resolution negotiation;
* lifecycle management;
* browser permission handling.

Where available, support:

* WebCodecs;
* requestVideoFrameCallback;
* OffscreenCanvas;
* Web Workers;
* WebAssembly;
* WebGPU.

Every advanced feature must have a fallback.

## 5.8 React package

`@octarget/react`

Provide hooks and components such as:

```ts
useOCTargetScanner()
useOCTargetGenerator()
<OCTargetSvg />
<OCTargetCamera />
<OCTargetDebugOverlay />
```

Keep framework logic separate from computer-vision logic.

## 5.9 React Native and Expo packages

Provide:

* `@octarget/react-native`;
* `@octarget/expo`.

The Expo integration must be designed for Android-first use while preserving future iOS compatibility.

Support Expo-managed applications where possible.

If a feature requires native code, document clearly whether it needs:

* Expo development build;
* custom development client;
* config plugin;
* EAS Build;
* prebuild;
* native module.

Do not assume Expo Go can execute custom native modules.

The first Expo implementation should support a pure-JavaScript or JS-plus-WASM path when feasible.

Provide an architecture that can later add a high-performance native path through:

* JSI;
* a React Native native module;
* Kotlin;
* Swift;
* C++;
* WebAssembly;
* ONNX Runtime;
* TensorFlow Lite.

Do not tightly couple the public API to a specific inference engine.

# 6. Machine-learning detector

Implement a detector architecture for:

* target bounding region;
* six semantic landmarks;
* detection confidence;
* landmark confidence;
* blur score;
* occlusion score;
* optional coarse orientation.

The detector must be small enough for real-time or near-real-time smartphone execution.

Evaluate at least these deployment strategies:

* TensorFlow Lite;
* ONNX Runtime Web;
* ONNX Runtime React Native;
* WebGPU;
* WebAssembly;
* MediaPipe Tasks if appropriate;
* a lightweight custom runtime only if justified.

The public library must expose an inference-adapter interface:

```ts
interface DetectorBackend {
  initialize(): Promise<void>;
  detect(frame: ImageFrame): Promise<RawDetection[]>;
  dispose(): Promise<void>;
}
```

Provide implementations or stubs for:

* browser WebAssembly;
* browser WebGPU;
* Node.js;
* Expo/React Native.

Do not hardcode the project around one model format.

The initial model may use a lightweight backbone inspired by:

* MobileNet;
* EfficientNet-Lite;
* YOLO nano-class detectors;
* compact keypoint estimators.

The exact architecture must be selected through benchmarking rather than assumption.

# 7. Hybrid detection pipeline

Use a hybrid neural and deterministic pipeline.

Recommended flow:

```text
camera frame
    ↓
multiscale image pyramid
    ↓
lightweight neural target detector
    ↓
six semantic landmark predictions
    ↓
local classical landmark refinement
    ↓
robust homography estimation
    ↓
canonical rectification
    ↓
classical symbol sampling
    ↓
optional neural symbol decoder
    ↓
probability fusion
    ↓
error correction
    ↓
CRC validation
    ↓
typed payload
```

The neural detector provides robustness.

The classical geometry and payload decoder provide:

* precision;
* explainability;
* reproducibility;
* independent validation;
* easier testing.

Do not allow a neural decoder to return arbitrary text without deterministic format validation and CRC verification.

# 8. Multi-frame decoding

Implement multi-frame fusion as a core feature.

The scanner must not treat every frame independently.

For a tracked target:

* accumulate landmark observations;
* smooth the homography;
* accumulate payload-cell probabilities;
* combine observations weighted by sharpness, view angle, contrast, and confidence;
* attempt decoding when enough evidence is available;
* continue improving confidence after the first detection;
* stop repeated user notifications for the same target;
* detect meaningful target changes.

Suggested accumulation logic:

```ts
interface CellEvidence {
  logProbabilityZero: number;
  logProbabilityOne: number;
  observationCount: number;
  totalWeight: number;
}
```

Frame weight may depend on:

* blur score;
* contrast;
* target pixel size;
* estimated angle;
* landmark reprojection error;
* glare;
* occlusion.

Implement safeguards against accumulating inconsistent frames from different targets.

# 9. Accessibility-oriented behavior

The primary use case includes blind and visually impaired users.

The library should generate structured guidance events rather than directly embedding speech.

Example events:

```ts
type GuidanceEvent =
  | { type: "target-detected"; direction: Direction }
  | { type: "move-left"; strength: number }
  | { type: "move-right"; strength: number }
  | { type: "move-up"; strength: number }
  | { type: "move-down"; strength: number }
  | { type: "move-closer"; strength: number }
  | { type: "hold-steady" }
  | { type: "decoding" }
  | { type: "target-read"; payload: DecodedPayload }
  | { type: "target-lost" };
```

Do not force one speech engine.

Allow applications to map guidance events to:

* speech synthesis;
* vibration;
* tones;
* haptic feedback;
* visual overlays.

Include rate limiting and duplicate suppression.

The detector should be able to discover targets without requiring precise camera aiming.

# 10. Synthetic-data generator

Build a reproducible synthetic training-data pipeline.

Generate canonical SVG targets, render them, and composite them into diverse scenes.

Simulate:

* random scale;
* extreme perspective;
* camera roll;
* partial visibility;
* partial occlusion;
* Gaussian blur;
* depth-of-field blur;
* directional motion blur;
* radial distortion;
* tangential distortion;
* rolling shutter;
* JPEG artifacts;
* sensor noise;
* low light;
* overexposure;
* shadows;
* glare;
* reflections;
* paper texture;
* glossy lamination;
* matte print;
* faded ink;
* low-quality printing;
* toner gaps;
* ink bleeding;
* wrinkles;
* folds;
* tears;
* dirt;
* scratches;
* rain spots;
* curved surfaces;
* oblique illumination;
* complex backgrounds;
* repeated geometric distractors;
* signs and logos;
* natural textures;
* partial cropping.

All augmentations must record ground-truth values for:

* target polygon;
* landmark coordinates;
* target identifier;
* homography;
* blur amount;
* occlusion mask;
* payload symbols;
* view angle;
* target pixel width.

Make training reproducible through seeds and versioned configuration.

# 11. Target-layout optimization

Do not assume the initial hand-designed layout is optimal.

Create a framework for evaluating multiple candidate constellations.

Represent target geometry parametrically:

```ts
interface LandmarkDefinition {
  shape: LandmarkShape;
  center: [number, number];
  scale: number;
  rotation: number;
  polarity: "dark" | "light";
}
```

Allow candidate layouts to vary:

* shape selection;
* position;
* scale;
* rotation;
* payload-region dimensions;
* quiet-zone dimensions;
* landmark count within supported bounds;
* redundancy.

Define an optimization score based on:

* low-resolution detection recall;
* landmark localization accuracy;
* false-positive rate;
* homography accuracy;
* decode success;
* blur resistance;
* perspective resistance;
* occlusion resistance;
* print robustness;
* visual compactness;
* difference from existing marker families.

Keep the output restricted to simple SVG primitives.

Do not allow the optimizer to create arbitrary adversarial textures that cannot be printed or understood.

# 12. Benchmarking

Create a benchmark suite before finalizing the target design.

Compare OCTarget with at least:

* QR Code;
* Data Matrix;
* AprilTag;
* ArUco;
* optionally other available open fiducial systems.

Do not include proprietary code without a compatible license.

Where NaviLens itself cannot be programmatically benchmarked, allow manual benchmark results to be recorded separately.

Measure:

* detection recall;
* decoding success;
* false positives per frame;
* landmark error;
* homography reprojection error;
* latency;
* memory usage;
* model size;
* minimum target pixel width;
* maximum view angle;
* performance under blur;
* performance under motion blur;
* performance under low contrast;
* performance under occlusion;
* performance on different print sizes;
* performance on different phones.

Define benchmark scenarios such as:

```text
Detection only:
target width 12–30 pixels

Geometry:
target width 25–60 pixels

ID decoding:
target width 40–90 pixels

Extended payload:
target width 80+ pixels
```

Treat these as experimental ranges, not guaranteed requirements.

Create machine-readable benchmark reports in JSON and human-readable reports in Markdown or HTML.

# 13. Testing

Use strict automated testing.

Include:

* unit tests;
* property-based tests;
* golden SVG tests;
* encoder/decoder round-trip tests;
* corruption tests;
* ECC tests;
* homography tests;
* deterministic-output tests;
* synthetic-image tests;
* regression-image tests;
* browser tests;
* Node.js tests;
* React tests;
* Expo integration tests where practical.

Golden SVG tests must detect accidental format changes.

Property-based tests should verify:

```text
decode(encode(payload)) == payload
```

for all supported payload types and valid lengths.

Test error correction by:

* flipping symbols;
* removing symbols;
* marking symbols uncertain;
* applying contiguous damage;
* applying random damage.

Test geometry by generating known projective transforms and validating recovered coordinates.

# 14. Performance requirements

The first prototype should aim for:

* real-time or interactive performance on modern Android smartphones;
* a detector model small enough for mobile download;
* minimal garbage generation in frame loops;
* worker-thread or off-main-thread browser processing;
* configurable frame rate;
* configurable image-pyramid depth;
* optional grayscale preprocessing;
* early rejection of impossible candidates;
* reusable typed-array buffers;
* explicit resource disposal.

Avoid converting full-resolution video frames to Base64.

Avoid unnecessary copies between:

* camera buffer;
* canvas;
* JavaScript;
* WebAssembly;
* inference engine.

Document platform-specific bottlenecks.

# 15. Public API design

Use strict TypeScript.

Avoid `any`.

Export stable public interfaces.

Example scanner API:

```ts
import {
  createScanner,
  type ScannerResult
} from "@octarget/vision";

const scanner = await createScanner({
  detectorBackend: "auto",
  enableTracking: true,
  enableMultiFrameFusion: true,
  profiles: ["id", "compact-url", "text"]
});

const results: ScannerResult[] = await scanner.processFrame(frame);

for (const result of results) {
  if (result.status === "decoded") {
    console.log(result.payload);
  }
}
```

Example result:

```ts
interface DecodedTargetResult {
  status: "decoded";
  trackId: string;
  payload: DecodedPayload;
  polygon: Point2D[];
  landmarks: LandmarkObservation[];
  detectionConfidence: number;
  decodingConfidence: number;
  blurScore: number;
  estimatedViewAngle?: number;
  targetPixelWidth: number;
  firstSeenAt: number;
  decodedAt: number;
}
```

Also expose intermediate diagnostic results for research and debugging.

# 16. Web demo

Create a web application that can:

* generate a target;
* preview its SVG;
* download or copy the SVG;
* print the target;
* open the camera;
* detect targets;
* draw target polygons;
* draw semantic landmarks;
* show confidence;
* show blur score;
* show payload-cell probabilities;
* show tracking state;
* show decoder status;
* show performance metrics;
* switch detector backends;
* record test frames with user consent;
* load static images for testing.

The interface must remain accessible.

Use semantic HTML and keyboard-friendly controls.

# 17. Expo demo

Create an Expo Android demo application.

It should:

* open the rear camera;
* process frames at a configurable rate;
* detect OCTarget markers;
* provide spoken or simulated spoken guidance;
* show a developer overlay;
* display the decoded payload;
* open decoded URLs only after explicit user action;
* avoid automatically navigating to untrusted URLs;
* handle permissions cleanly;
* work through EAS Build;
* document whether a development build is required.

Provide:

* `app.json` or `app.config.ts`;
* EAS configuration;
* required config plugins;
* Android permissions;
* build instructions;
* debugging instructions;
* performance notes.

# 18. Security and privacy

Treat decoded content as untrusted.

Do not automatically:

* execute scripts;
* open arbitrary deep links;
* navigate to unknown schemes;
* render unsafe HTML.

Validate URLs.

Allow applications to implement allowlists.

Do not upload camera frames by default.

All detection and decoding should work locally.

Any telemetry must be opt-in.

Do not include personally identifiable information in generated targets unless explicitly requested by the calling application.

# 19. Documentation

Produce detailed documentation.

Required documents:

```text
README.md
docs/architecture/system-overview.md
docs/architecture/detection-pipeline.md
docs/architecture/mobile-runtime.md
docs/format-specification/v1.md
docs/format-specification/payload-profiles.md
docs/format-specification/error-correction.md
docs/accessibility/guidance-events.md
docs/benchmarking/methodology.md
docs/training/synthetic-data.md
docs/training/model-training.md
docs/integrations/browser.md
docs/integrations/node.md
docs/integrations/react.md
docs/integrations/expo.md
docs/security/threat-model.md
docs/research/prior-art-notes.md
```

The prior-art notes must explain that the project intentionally avoids copying existing designs and that a technical implementation is not equivalent to a legal Freedom to Operate analysis.

Do not claim that the design is patent-safe.

# 20. Licensing

Use a permissive open-source license, preferably Apache-2.0, unless the repository owner specifies another license.

Clearly separate:

* source-code license;
* model license;
* training-data license;
* third-party assets;
* benchmark datasets.

Do not include assets with unclear licensing.

# 21. Development phases

Implement the project incrementally.

## Phase 0: repository foundation

Deliver:

* pnpm monorepo;
* TypeScript configuration;
* linting;
* formatting;
* tests;
* CI;
* package boundaries;
* documentation skeleton.

## Phase 1: format specification and SVG generator

Deliver:

* initial six-landmark target definition;
* payload ID profile;
* serialization;
* CRC;
* basic ECC;
* spatial interleaving;
* deterministic SVG renderer;
* CLI;
* golden tests.

Do not begin ML work before the target format can be generated and deterministically decoded from canonical samples.

## Phase 2: canonical decoder

Deliver:

* payload-region sampler;
* hard-symbol decoder;
* soft-symbol decoder;
* ECC recovery;
* corruption tests;
* rectified-image test fixtures.

## Phase 3: synthetic image pipeline

Deliver:

* target renderer;
* projective transformations;
* blur and noise augmentation;
* background compositing;
* annotations;
* reproducible dataset generation.

## Phase 4: classical prototype detector

Deliver:

* grayscale preprocessing;
* candidate region extraction;
* blob and shape analysis;
* approximate landmark matching;
* homography;
* decoding from relatively clean images.

This detector may not meet the final performance targets. It serves as a baseline and test oracle.

## Phase 5: neural detector

Deliver:

* training pipeline;
* lightweight detector;
* six semantic keypoints;
* model export;
* browser runtime;
* Node runtime;
* evaluation report.

## Phase 6: hybrid refinement and tracking

Deliver:

* classical landmark refinement;
* robust homography;
* multi-frame tracking;
* evidence accumulation;
* duplicate suppression;
* confidence model.

## Phase 7: browser integration

Deliver:

* camera package;
* worker pipeline;
* WebAssembly or WebGPU backend where useful;
* accessible web demo.

## Phase 8: Expo Android integration

Deliver:

* Expo package;
* Android demo;
* EAS Build configuration;
* local model inference;
* guidance events;
* performance profiling.

## Phase 9: benchmark and target redesign

Deliver:

* comparison with existing open markers;
* quantitative reports;
* revised landmark geometry;
* revised payload density;
* documented design decisions.

Do not freeze the final visual design before completing this phase.

# 22. Immediate implementation task

Start by completing Phase 0 and Phase 1 only.

Before writing code:

1. inspect the repository;
2. summarize the existing state;
3. propose the monorepo structure;
4. identify major technical decisions;
5. create a concise implementation plan;
6. list assumptions;
7. identify any existing code that should be preserved.

Then implement:

* TypeScript monorepo;
* `@octarget/core`;
* `@octarget/svg`;
* `@octarget/cli`;
* initial format specification;
* six-landmark canonical target;
* ID payload profile;
* compact URL payload profile;
* CRC;
* initial Reed-Solomon or BCH integration;
* deterministic interleaver;
* deterministic SVG output;
* unit tests;
* property-based round-trip tests;
* golden SVG tests;
* CLI examples;
* basic browser preview application.

The initial target layout must be treated as an experimental version:

```text
format version: 0
status: experimental
```

Do not advertise it as stable.

# 23. Coding standards

Use:

* TypeScript strict mode;
* ES modules;
* explicit exported types;
* immutable data where practical;
* pure functions in the core encoder;
* dependency injection for model backends;
* descriptive error types;
* structured logging hooks;
* reproducible tests;
* clear comments for non-obvious algorithms.

Do not:

* use global mutable state;
* hide binary layouts in unexplained magic numbers;
* embed Node-only APIs in portable packages;
* put React dependencies in core packages;
* silently ignore malformed payloads;
* return decoded content without CRC validation;
* build the entire project as one package;
* place ML-specific logic inside the SVG encoder;
* create placeholder implementations that falsely report success.

When an implementation is incomplete, return an explicit unsupported or not-implemented result.

# 24. Deliverables for the first Codex iteration

At the end of the first iteration provide:

1. repository tree;
2. architecture summary;
3. completed source files;
4. target format version 0 specification;
5. examples of generated SVG targets;
6. CLI commands;
7. test results;
8. known limitations;
9. decisions still requiring experiments;
10. next recommended implementation step.

Also create a document named:

```text
docs/architecture/design-rationale.md
```

It must explain why the target uses:

* monochrome printing;
* separate detection and payload regions;
* six different landmarks;
* no continuous border;
* no regular QR-like outer grid;
* multiscale detection;
* deterministic decoding;
* multi-frame fusion;
* a hybrid neural and geometric pipeline.

# 25. Fundamental design principle

Throughout the project, preserve this principle:

> Detection, geometric localization, and payload decoding are separate problems and must be optimized separately.

The distant, blurred representation of the target must provide strong low-frequency evidence for detection.

The medium-resolution representation must provide redundant geometric landmarks.

The high-resolution representation must provide error-corrected payload data.

Do not sacrifice long-distance detectability merely to increase payload capacity.

Prefer:

* short identifiers;
* resolver-based URLs;
* strong error correction;
* reliable decoding;
* local processing;
* accessibility;
* measurable performance.

Build the system as a research-quality open platform rather than as a quick QR-code replacement.
