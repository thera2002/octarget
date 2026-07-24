# @octarget/benchmarking

Synthetic, full-pipeline robustness benchmarks for OCTarget: detect → rectify → decode, run
against generated (not photographed) scenes so results are deterministic and fast enough for
routine regression testing.

This is a Node-only internal tool, not a published package. It complements, and does not
replace, the real-camera validation plan in `docs/testing/webcam-validation.md`.

## What it tests today

`runDistanceSweep` composites a full synthetic target (six landmarks and the payload lattice,
see `rasterizeCanonicalTarget`) into a larger simulated camera frame at a range of apparent
widths — smaller widths simulate greater distance — and runs each frame through
`detectClassicalTargets` → `rectifyFromCorrespondences` → `decodeRectifiedTarget`, exactly as
`apps/webcam-lab` does with a live camera frame. It reports, per width: whether the constellation
was found, how many landmarks were labelled, mean landmark localization error, and whether the
payload decoded to the expected identifier.

This is the first of several planned robustness dimensions (distance/scale only); off-center
framing, shear/perspective, and roll are not modelled yet — `composeDistanceScene` is
deliberately built on a general four-point homography so those can reuse it by supplying
different destination corners.

## Running it

```bash
npx tsc -b packages/benchmarking
node packages/benchmarking/scripts/run-distance-sweep.mjs
```

This prints a table to stdout and writes `reports/distance-sweep.json` (git-ignored — it's a
local diagnostic run, not yet a versioned report per `docs/benchmarking/methodology.md`, which
also requires cross-format comparison and confidence intervals).

`src/distance-sweep.test.ts` pins today's behavior at one large and one very small width as a
regression guard, run as part of the normal `vitest` suite.
