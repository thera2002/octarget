# @octarget/benchmarking

Synthetic, full-pipeline robustness benchmarks for OCTarget: detect → rectify → decode, run
against generated (not photographed) scenes so results are deterministic and fast enough for
routine regression testing.

This is a Node-only internal tool, not a published package. It complements, and does not
replace, the real-camera validation plan in `docs/testing/webcam-validation.md`.

## What it tests today

All sweeps composite a full synthetic target (six landmarks and the payload lattice, see
`rasterizeCanonicalTarget`) into a larger simulated camera frame under a simulated camera pose
(`composeScene`, a single pinhole-camera projection covering distance, off-center framing,
in-plane roll, and out-of-plane tilt/shear at once), then run each frame through
`detectClassicalTargets` → `rectifyFromCorrespondences` → `decodeRectifiedTarget`, exactly as
`apps/webcam-lab` does with a live camera frame. Each sweep varies one pose dimension and reports,
per step: whether the constellation was found, how many landmarks were labelled, mean landmark
localization error against the known synthetic ground truth, and whether the payload decoded to
the expected major/minor values.

| Sweep               | Varies                                     | Held fixed                            |
| ------------------- | ------------------------------------------ | ------------------------------------- |
| `runDistanceSweep`  | apparent target width (proxy for distance) | fronto-parallel, centered             |
| `runShearSweep`     | out-of-plane tilt (keystone distortion)    | representative distance, centered     |
| `runRollSweep`      | in-plane camera rotation                   | representative distance, centered     |
| `runOffCenterSweep` | horizontal offset from frame center        | representative distance, no tilt/roll |

These vary one dimension at a time; they don't yet cover combined degradations (e.g. blur +
shear + off-center together, which is what a real handheld, non-visually-verified shot looks
like) or photometric effects (low light, contrast) — see `renderRectifiedFixture` in
`@octarget/decoder/testing` for the existing (decoder-only, not full-pipeline) photometric
degradation model.

## Running it

```bash
npx tsc -b packages/benchmarking
node packages/benchmarking/scripts/run-robustness-sweeps.mjs
```

This prints one table per sweep to stdout and writes `reports/robustness-sweeps.json`
(git-ignored — it's a local diagnostic run, not yet a versioned report per
`docs/benchmarking/methodology.md`, which also requires cross-format comparison and confidence
intervals).

Each `src/*-sweep.test.ts` file pins today's pass/fail boundary at one or two points as a
regression guard, run as part of the normal `vitest` suite.
