# OCTarget

OCTarget (Open Constellation Target) is a research-oriented, passive printed
visual target for long-range discovery and accessible camera guidance. It uses
six large, asymmetric landmarks around a separate error-corrected payload field.

> **Format version 0 is experimental.** The visual geometry has not completed
> comparative camera benchmarking and must not be used as a stable archival
> format or safety-critical navigation aid.

The repository currently implements Phases 0–2: foundation, format generation,
and canonical raster decoding:

- strict TypeScript packages with ESM output;
- portable ID and compact-URL payload encoding/decoding;
- CRC-32C, Reed–Solomon over GF(256), and deterministic spatial interleaving;
- a canonical six-landmark layout and irregular binary payload cells;
- deterministic, print-sized SVG output;
- local illumination normalization and probabilistic payload-cell sampling;
- erasure-aware canonical raster decoding;
- reproducible PGM fixtures with recorded ground truth and digests;
- Node.js CLI and an accessible browser preview;
- unit, property, corruption, round-trip, and golden-output tests.

Automatic camera detection, tracking, neural inference, and mobile demos are
deliberately not implemented yet. Geometry and manual rectification are
available for synthetic and guided webcam testing.

## Packages

| Package              | Runtime             | Responsibility                                   |
| -------------------- | ------------------- | ------------------------------------------------ |
| `@octarget/core`     | JavaScript ES2022   | Format, payloads, ECC, layout, canonical decode  |
| `@octarget/decoder`  | JavaScript ES2022   | Rectified raster normalization and soft sampling |
| `@octarget/geometry` | JavaScript ES2022   | Homography, projection, inversion, and RANSAC    |
| `@octarget/vision`   | JavaScript ES2022   | Platform-neutral warp and rectification          |
| `@octarget/svg`      | Browser and Node.js | Deterministic SVG, Blob, and data URL output     |
| `@octarget/cli`      | Node.js 20+         | Safe command-line file generation                |

`@octarget/core` and `@octarget/decoder` have no runtime dependencies and use no
DOM or Node-specific API. This keeps them suitable for browsers, Node.js,
workers, React Native, Expo JavaScript runtimes, and future native bindings.

## Development

```bash
pnpm install
pnpm check
pnpm build
pnpm --filter @octarget/web-preview dev
pnpm --filter @octarget/webcam-lab dev
```

## Library use

```ts
import { encodeTarget, decodeTargetSymbols } from "@octarget/core";
import { renderTargetSvg } from "@octarget/svg";

const encoded = encodeTarget({
  payload: { type: "id", namespace: 7, identifier: 42n },
  errorCorrection: "high"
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

Compact URLs carry a resolver name and token, not an arbitrary URL:

```ts
const encoded = encodeTarget({
  payload: {
    type: "compact-url",
    resolver: "museum",
    identifier: "object-1234"
  },
  errorCorrection: "high"
});
```

## CLI

```bash
octarget encode \
  --profile id \
  --namespace 7 \
  --identifier 42 \
  --width-mm 180 \
  --ecc high \
  --output object-42.svg

octarget encode \
  --profile compact-url \
  --resolver museum \
  --identifier object-1234 \
  --width-mm 180 \
  --output object-1234.svg
```

The CLI refuses to overwrite existing files. See the [format specification](docs/format-specification/v1.md)
and [system architecture](docs/architecture/system-overview.md).

## Licensing

Source code is Apache-2.0. No detector models, training data, third-party image
assets, or benchmark datasets are distributed in this iteration; those assets
will require explicit, separately documented licenses.
