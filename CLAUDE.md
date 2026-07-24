# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

OCTarget (Open Constellation Target) is a strict-TypeScript pnpm monorepo implementing a passive
printed visual target format for long-range discovery and accessible camera guidance — six large
asymmetric landmarks around an error-corrected payload field, designed to be portable across
browser, Node, React Native, and Expo runtimes. The original design brief (blind/visually-impaired
accessibility use case, cross-platform constraints, modular architecture) is in
`docs/initial-prompt.md` — consult it for "why" questions on scope and constraints.

> **Format v3 is experimental.** The visual geometry has not completed comparative camera
> benchmarking and must not be treated as a stable archival format or safety-critical navigation
> aid. Be conservative about suggesting breaking changes without noting this.

## About `AGENTS.md`

The root `AGENTS.md` file holds project-specific development rules for OCTarget (process for
non-trivial changes, type-safety and async conventions, logging/dead-code policy). Read it — it
applies to all work in this repo.

## Commands

```bash
pnpm install              # install deps (pnpm 10.13.1 pinned via packageManager; Node >=20.19, CI uses 22)
pnpm check                 # lint + typecheck + test — the CI gate; run before considering work done
pnpm lint                  # eslint .
pnpm typecheck              # tsc -b --pretty false (project-references build across all packages)
pnpm test                   # vitest run
pnpm test:update            # vitest -u (update snapshots/golden output)
pnpm build                  # pnpm -r --if-present build
pnpm clean                  # pnpm -r --if-present clean
pnpm format / format:check  # prettier --write . / --check .
```

Run a single test file or test name directly with vitest:

```bash
pnpm vitest run packages/core/src/codec.test.ts
pnpm vitest run -t "<test name>"
```

Run an app locally (Vite dev servers):

```bash
pnpm --filter @octarget/web-octarget-gen dev   # encode + render preview
pnpm --filter @octarget/webcam-lab dev    # live webcam/photo detection lab
```

Regenerate decoder test fixtures (reproducible PGM rasters with recorded ground truth/digests,
under `packages/decoder/fixtures`):

```bash
pnpm --filter @octarget/decoder fixtures:generate
```

## Architecture

Monorepo layout: `packages/*` (library code) + `apps/*` (Vite web apps), wired together with pnpm
workspaces and TypeScript project references (`tsc -b`).

| Package              | Runtime             | Responsibility                                   |
| -------------------- | ------------------- | ------------------------------------------------ |
| `@octarget/core`     | JavaScript ES2022   | Format, payloads, ECC, layout, canonical decode  |
| `@octarget/decoder`  | JavaScript ES2022   | Rectified raster normalization and soft sampling |
| `@octarget/detector` | JavaScript ES2022   | Classical constellation candidate detection      |
| `@octarget/geometry` | JavaScript ES2022   | Homography, projection, inversion, and RANSAC    |
| `@octarget/vision`   | JavaScript ES2022   | Platform-neutral warp and rectification          |
| `@octarget/svg`      | Browser and Node.js | Deterministic SVG, Blob, and data URL output     |
| `@octarget/cli`      | Node.js 20+         | Safe command-line file generation                |

Dependencies flow one way — `core` and `geometry` have zero runtime deps, and `core`/`decoder` use
no DOM/Node-specific API (portable to browser, Node, workers, React Native, Expo):

```
applications ──> cli / web preview
                     │
                     v
                   svg ──> core
                            ^
camera adapters ──> detector ──> vision + geometry ──> decoder
```

**Detection pipeline** (platform-neutral end-to-end flow, see `docs/architecture/detection-pipeline.md`):

```
ImageFrame → pyramid → detector adapter → six keypoints
→ classical landmark refinement → robust homography
→ canonical grayscale image → soft cell samples
→ quality-gated single-frame decode or multi-frame fusion → Reed–Solomon → CRC-16 → typed payload
```

Concrete call chain (see `apps/webcam-lab/src/main.ts`): `detectClassicalTargets` (detector) →
`rectifyFromCorrespondences` (vision, using geometry) → `decodeRectifiedTarget` (decoder —
internally calls `sampleRectifiedPayload` then `decodeTargetProbabilities` from core).

Only the front half of the pipeline is implemented today: `packages/detector/src/classical.ts` is
a deterministic baseline (grayscale → Otsu threshold → connected components → local bullseye
topology scoring → constellation search → six-anchor geometric verification). Temporal tracking
accepts a high-quality frame immediately or fuses up to three frames; learned inference is not
implemented yet. Manual anchor selection remains available as a diagnostic fallback.

For deeper detail, `docs/architecture/system-overview.md` and
`docs/architecture/detection-pipeline.md` are authoritative; `docs/format-specification/v3.md`
covers the wire format.

## Testing

Tests use Vitest and are colocated as `packages/*/src/*.test.ts` (no tests currently in `apps/*`).
`fast-check` is used for property-based tests. Vitest resolves `@octarget/*` imports to each
package's `src/index.ts` directly, so tests run against source, not `dist`.

## CLI

Binary name `octarget` (entry `packages/cli/src/bin.ts`). It refuses to overwrite existing output
files.

```bash
octarget encode \
  --namespace 7 \
  --identifier 42 \
  --width-mm 180 \
  --output object-42.svg
```

## Licensing

Source code is Apache-2.0. No detector models, training data, third-party image assets, or
benchmark datasets are distributed in this iteration — those require explicit, separately
documented licenses before being added.
