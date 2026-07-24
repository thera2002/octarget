# Getting started

A short manual for using OCTarget as a library: generating targets, decoding
them, and running the full camera detection pipeline. See the
[README](../README.md) for a project overview and [format specification](format-specification/v3.md)
for the wire format.

> Format v3 is experimental — see [CLAUDE.md](../CLAUDE.md) for status.

## Install

```bash
pnpm add @octarget/core @octarget/svg
```

Add `@octarget/detector`, `@octarget/vision`, `@octarget/geometry`, and
`@octarget/decoder` only if you need camera-side detection; add `@octarget/cli`
for the `octarget` binary. Package responsibilities are listed in the
[README](../README.md#packages).

## 1. Encode a target

`encodeTarget` turns a payload into a Reed–Solomon-protected, spatially
interleaved symbol array. It performs no rendering or I/O.

```ts
import { encodeTarget } from "@octarget/core";

const encoded = encodeTarget({
  payload: { type: "id", namespace: 7, identifier: 42n }
});
```

V3 accepts a namespace in `0..255` and an identifier in `0..65535`; resolve
the resulting reference in your own catalogue.

## 2. Render it as SVG

```ts
import { renderTargetSvg } from "@octarget/svg";

const svg = renderTargetSvg(encoded, {
  physicalWidthMm: 180,
  page: "a4-portrait",
  includeHumanLabel: true,
  label: "Object 42",
  includeCropMarks: true
});
```

`renderTargetSvg` is deterministic and byte-stable for the same input — useful
for golden-file tests. In Node.js, write the string to disk:

```ts
import { writeFile } from "node:fs/promises";

await writeFile("object-42.svg", svg, "utf8");
```

## 3. Or use the CLI

```bash
octarget encode \
  --namespace 7 \
  --identifier 42 \
  --width-mm 180 \
  --output object-42.svg
```

The CLI refuses to overwrite an existing output file. Run `octarget --help`
for every flag.

## 4. Decode a rectified raster

If you already have a perspective-corrected (rectified) target image — for
example from a scanner, or already warped by your own code — decode it
directly:

```ts
import { decodeRectifiedTarget } from "@octarget/decoder";

const result = decodeRectifiedTarget({
  width: 800,
  height: 800,
  format: "rgba8", // "gray8" | "rgb8" | "rgba8"
  data: frame // Uint8Array | Uint8ClampedArray
});

if (result.decode.ok) {
  console.log(result.decode.payload);
} else {
  console.error(result.decode.error.code, result.decode.error.message);
}
```

`result.sampling` carries diagnostics (contrast, alignment correction,
per-symbol confidence) useful when tuning capture quality.

## 5. Full pipeline: raw camera frame to payload

For an unrectified photo or camera frame, run the classical detector to find
the six landmarks, rectify the frame with `@octarget/vision`, then decode:

```ts
import { LANDMARKS } from "@octarget/core";
import { decodeRectifiedTarget } from "@octarget/decoder";
import { detectClassicalTargets } from "@octarget/detector";
import { rectifyFromCorrespondences } from "@octarget/vision";
import type { ImageFrame } from "@octarget/vision";

// frame: ImageFrame captured from a canvas, file, or camera adapter
const frame: ImageFrame = { width, height, format: "rgba8", data };

const [detection] = detectClassicalTargets(frame);
if (detection === undefined) {
  console.log("No target found");
} else {
  const sourcePoints = detection.landmarks.map((landmark) => landmark.point);
  const canonicalPoints = detection.landmarks.map((landmark) => LANDMARKS[landmark.index].center);

  const rectified = rectifyFromCorrespondences(frame, sourcePoints, canonicalPoints, {
    width: 800,
    height: 800
  });

  const result = decodeRectifiedTarget(rectified.image);
  if (result.decode.ok) console.log(result.decode.payload);
}
```

`detectClassicalTargets` is a deterministic baseline (grayscale → threshold →
connected components → local bullseye topology scoring → constellation search → geometric
verification). It has no temporal tracking or learned inference yet; see
[docs/architecture/detection-pipeline.md](architecture/detection-pipeline.md)
for the full pipeline design and current limitations.

## Where to go next

- [docs/format-specification/v3.md](format-specification/v3.md) — wire format,
  payload profiles, error correction.
- [docs/architecture/system-overview.md](architecture/system-overview.md) —
  package boundaries and data flow.
- [docs/architecture/detection-pipeline.md](architecture/detection-pipeline.md) —
  end-to-end detection design.
- [docs/integrations/](integrations/) — platform notes for browser, Node.js,
  React, and Expo.
- `apps/webcam-lab/src/main.ts` — a working example of the full detect →
  rectify → decode pipeline against a live webcam or a still photo.
