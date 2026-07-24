# OCTarget

OCTarget (Open Constellation Target) is a research-oriented, passive printed
visual target for long-range discovery and accessible camera guidance. It uses
six large, asymmetric landmarks around a separate error-corrected payload field.

Its primary accessibility goal is to help blind and low-vision people find and
identify a target from several metres away. The large constellation is designed
to be acquired without precisely centring the camera on the payload, unlike a
QR code, and can therefore provide approach guidance before close-range
identity decoding.

> **Format version 2 is experimental.** The visual geometry has not completed
> comparative camera benchmarking and must not be used as a stable archival
> format or safety-critical navigation aid.

The repository currently implements the foundation, v3 target generation,
canonical raster decoding, projective rectification, and an initial classical
constellation detector:

- strict TypeScript packages with ESM output;
- compact long-range museum-ID encoding/decoding;
- CRC-16, Reed–Solomon over GF(256), and deterministic spatial interleaving;
- a canonical six-bullseye-anchor layout and irregular binary payload cells;
- deterministic, print-sized SVG output;
- local illumination normalization and probabilistic payload-cell sampling;
- erasure-aware canonical raster decoding;
- reproducible PGM fixtures with recorded ground truth and digests;
- Node.js CLI and an accessible browser preview;
- deterministic grayscale candidate extraction, local bullseye topology scoring,
  and geometric six-anchor verification;
- a local webcam/photo laboratory with live constellation overlay;
- platform-neutral multi-frame evidence fusion with rate-limited guidance events;
- unit, property, corruption, round-trip, and golden-output tests.

The classical detector is an experimental acquisition baseline. The included
scan-session state machine accepts a high-quality frame immediately or fuses
soft samples from up to three frames, but learned inference, target
re-identification, and mobile demos are not implemented yet; manual landmark
selection remains available as a diagnostic fallback.

## Packages

| Package              | Runtime             | Responsibility                                   |
| -------------------- | ------------------- | ------------------------------------------------ |
| `@octarget/core`     | JavaScript ES2022   | Format, payloads, ECC, layout, canonical decode  |
| `@octarget/decoder`  | JavaScript ES2022   | Rectified raster normalization and soft sampling |
| `@octarget/detector` | JavaScript ES2022   | Classical constellation candidate detection      |
| `@octarget/tracking` | JavaScript ES2022   | Multi-frame evidence fusion and scan events      |
| `@octarget/geometry` | JavaScript ES2022   | Homography, projection, inversion, and RANSAC    |
| `@octarget/vision`   | JavaScript ES2022   | Platform-neutral warp and rectification          |
| `@octarget/svg`      | Browser and Node.js | Deterministic SVG, Blob, and data URL output     |
| `@octarget/cli`      | Node.js 20+         | Safe command-line file generation                |

`@octarget/core` and `@octarget/decoder` have no runtime dependencies and use no
DOM or Node-specific API. This keeps them suitable for browsers, Node.js,
workers, React Native, Expo JavaScript runtimes, and future native bindings.

## Development

```bash
npm run check
npm run build
npm run web-octarget-gen
npm run webcam-lab
```

See [docs/getting-started.md](docs/getting-started.md) for a fuller manual,
including the raw-camera-frame detection pipeline.

## Library use

```ts
import { encodeTarget, decodeTargetSymbols } from "@octarget/core";
import { renderTargetSvg } from "@octarget/svg";

const encoded = encodeTarget({
  payload: { type: "id", namespace: 7, identifier: 42n }
});

const svg = renderTargetSvg(encoded, {
  physicalWidthMm: 180,
  includeHumanLabel: true,
  label: "Object 42"
});

const decoded = decodeTargetSymbols(encoded.symbols);
if (decoded.ok) console.log(decoded.payload);
```

An already rectified raster can be decoded directly:

```ts
import { decodeRectifiedTarget } from "@octarget/decoder";

const result = decodeRectifiedTarget({
  width: 800,
  height: 800,
  format: "rgba8",
  data: frame
});
```

V3 stores a 8-bit namespace and a 16-bit museum identifier. Applications map
this compact reference to their own catalogue or resolver.

## CLI

```bash
octarget encode \
  --namespace 7 \
  --identifier 42 \
  --width-mm 180 \
  --output object-42.svg

octarget encode \
  --namespace 7 \
  --identifier 42 \
  --page a4 \
  --output object-42-a4.svg
```

The CLI refuses to overwrite existing files. See the [format specification](docs/format-specification/v3.md)
and [system architecture](docs/architecture/system-overview.md).

## Licensing

Source code is Apache-2.0. No detector models, training data, third-party image
assets, or benchmark datasets are distributed in this iteration; those assets
will require explicit, separately documented licenses.

## Authors
Fabio Bettio - fabio.bettio@gmail.com

Andrea Ferrero - a.ferrero1971@gmail.com
