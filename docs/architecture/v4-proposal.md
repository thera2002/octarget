# OCTarget v4 — design proposal (draft, not ratified)

Status: **proposal for discussion**. Nothing here is implemented. Per `AGENTS.md`, this document
states the root cause, why a local patch is insufficient, the proposed structural change, and the
risks, so the architectural decision can be taken before any code is written.

## 1. Goal

Serve blind and low-vision users who **cannot aim a camera**. The user sweeps the phone roughly in
the direction of a target while walking; there is no framing, no focus lock, and no steady hold.

The payload shrinks to a single 24-bit identifier:

| Field   |    Size | Range    |
| ------- | ------: | -------- |
| `major` |  8 bits | 0–255    |
| `minor` | 16 bits | 0–65535  |

This is a much weaker requirement than v3's payload, and that slack is the budget we spend on
range and blur robustness.

## 2. Measured evidence: where v3 actually breaks

Run through the existing `packages/benchmarking` pipeline (`detectClassicalTargets` →
`rectifyFromCorrespondences` → `decodeRectifiedTarget`), 1280×960 frame, fronto-parallel and
centred unless stated. `--` = detector returned nothing, `det` = detected but decode failed,
`DEC` = correct identifier recovered.

**Geometry only (what the repo measures today):**

```
w=900..70px   detected, 6 landmarks, mean landmark error 0.2–0.8px, DECODED
w=55px and below   no detection
tilt 0–60°    DECODED at every width tested (500, 320, 220px)
roll 0–90°    DECODED
```

**With Gaussian blur added (what the repo does not measure):**

```
            s0     s1     s2     s3     s5     s8
w=500px    DEC    DEC    DEC    --     --     --
w=320px    DEC    DEC    --     --     --     --
w=220px    DEC    --     --     --     --     --
w=140px    DEC    --     --     --     --     --
w=100px    DEC    --     --     --     --     --

Additive noise (sigma up to 12–20 gray levels): DECODED throughout — noise is not the problem.
Realistic combo (35° tilt + noise 6 + blur): w=500px survives sigma 2; w=320px fails at sigma 1.
```

Three conclusions, in order of importance:

1. **The binding constraint is blur, and only blur.** Distance, tilt, roll and sensor noise are all
   handled well. A blur sigma of 1–3 px destroys the pipeline at any range beyond half a metre.
2. **The failure is catastrophic, not graceful.** The detector returns *nothing* — it does not
   return a degraded candidate. There is no `approach` state to fall back on, and no partial
   evidence to accumulate.
3. **The current benchmark overstates robustness.** `packages/benchmarking/src/scene.ts` applies a
   perspective warp and nothing else: no blur, no defocus, no print MTF, no illumination. Every
   robustness number in the repo today is an upper bound taken under ideal optics.

### Why this is decisive for the target user

Blur budget for someone sweeping a phone indoors: at 1/30 s exposure and a slow 5°/s pan, motion
blur is already ≈3 px at 1080p; a normal 20°/s sweep gives ≈13 px. Add defocus, because there is no
time (and, for this user, no ability) to let autofocus converge.

**The operating regime of the intended user is entirely outside v3's envelope.** Converting the
table above to distance (1280 px frame, ~67° HFoV → 1095 px/rad, 18 cm print): v3 reaches ~2.8 m in
perfect optics, but only ~0.4 m once realistic blur and tilt are present. That is worse than a QR
code, for a format whose whole purpose is long range.

### Root cause

`packages/detector/src/classical.ts` finds landmarks by global Otsu threshold → connected
components → bullseye topology scoring. A bullseye is a *thin-ring topology*: blur merges the dark
ring, light annulus and dark core into one gray blob, the topological signature disappears, and
connected-component analysis has nothing to find. The detector is built on exactly the image
property that blur destroys first.

Secondarily, v3 spends 72 small cells (nominal radius 21–23 units in a 1000-unit canvas, ~8 mm at a
180 mm print) to carry what is, in the new requirement, 24 bits of user data. Those cells are the
highest-frequency content on the target, so they are the first thing an optical low-pass filter
removes.

## 3. What the state of the art does

- **[CCTag](https://github.com/alicevision/CCTag)** (Calvet et al., CVPR 2016) — concentric circles,
  explicitly designed for and demonstrated under 15 px motion blur, low light and partial occlusion.
  Circle/ellipse fitting integrates hundreds of edge pixels, so pose stays sub-pixel where 4-corner
  methods collapse. This is the single most relevant blur result in the literature.
- **[Fractal Markers](https://ieeexplore.ieee.org/document/8890613/)** (Romero-Ramírez et al., IEEE
  Access 2019) — markers recursively nested at multiple scales, so one printed tag is detectable
  across a wide distance range and under partial occlusion, instead of having one narrow operating
  band.
- **[DeepTag](https://arxiv.org/pdf/2105.13731)** (TPAMI) and
  **[DeepFormableTag](https://arxiv.org/abs/2206.08026)** (SIGGRAPH 2021) — the marker pattern and
  the detector network are optimised *jointly* through a differentiable renderer that simulates
  perspective, defocus, motion blur, specular reflection, colour alteration and sensor noise.
  DeepFormableTag decodes 36-bit messages at ~29 fps under severe deformation.
- **[Ninja Codes](https://arxiv.org/html/2510.18976)** (2025) — same end-to-end recipe (encoder
  U-Net, region detector, corner detector, decoder, adversary), 36 raw bits reduced to 24 usable
  bits after error correction. Confirms 24 bits is a comfortable capacity for a learned marker.
- **[DeepArUco++](https://arxiv.org/pdf/2411.05552)** (2024) and
  **[PACMAN](https://www.sciencedirect.com/science/article/abs/pii/S0262885625004093)** — CNN
  detection/decoding of conventional tags under adverse lighting and occlusion.
- **[NaviLens](https://www.navilens.org/en/) ddTags** — the direct competitor for this exact use
  case. 5×5 grid of cyan/magenta/yellow/black cells inside a black-and-white border. A 20 cm tag
  reads at up to 12 m in ~0.03 s, 160° field of view, while the user is moving, with no focus and
  no aiming. Deployed by TMB Barcelona, RNIB, Kellogg's packaging.

Calibrating against NaviLens: 20 cm at 12 m is ≈18 px of tag width at 1080p, ≈55 px at 4K. Their
design works because it needs only **25 large cells**, uses **colour** for 2 bits per cell, and
detects on a coarse, low-frequency structure. It is the existence proof that the requirement is
achievable — and the benchmark v4 must beat.

## 4. Proposed v4 architecture

### 4.1 The organising idea: scale-graded payload

`major` and `minor` are not just a payload split — they map onto a **physical scale hierarchy**,
and onto what the user needs to hear at each distance.

| Layer       | Carries                  | Cells             | Readable at         | Announced as            |
| ----------- | ------------------------ | ----------------- | ------------------- | ----------------------- |
| Beacon      | presence only            | annulus           | maximum range       | "target on your left"   |
| Outer ring  | `major` (8 b), rate 1/2  | 16 sectors        | ~1.5× nominal range | "Wing 3, ceramics"      |
| Inner field | `minor` (16 b) + CRC-8   | 64 cells (8×8)    | nominal range       | "Exhibit 4271, amphora" |

The user gets useful, *correct* information at every distance instead of a binary
decoded/not-decoded outcome, and each layer degrades into the one above it. This is the accessibility
win, and it falls straight out of the payload semantics the requirement already specifies.

### 4.2 Geometry

- **Beacon / pose primitive: a concentric annulus** (outer dark ring, wide light gap, dark core)
  spanning the full target, replacing the six separate bullseye landmarks. Rationale: a circle
  projects to an ellipse under any perspective; fitting that ellipse uses every boundary pixel, so
  it survives blur far better than isolated corners or thin-ring topology scoring (CCTag's result).
  It also yields centre, scale and pose in one fit, which is what the guidance loop needs.
  Orientation is resolved by a single asymmetric notch plus the cyclic code below.
- **Outer ring: 16 large angular sectors** carrying `major` (8 bits) at rate 1/2. Sectors on a ring
  at radius 0.4 W give a circumference of ≈2.5 W, so each sector stays large even when the whole
  target is only tens of pixels wide. Decode cyclically — try all 16 rotations, accept the one the
  code validates; 16 trials is free.

  The sector count is the outcome of a trade that has to be stated explicitly, because it does not
  have a free lunch. For this layer to be readable at 2× the inner field's range, the target is only
  ~29 px wide, giving a 74 px circumference — at the ~6 px minimum sector width that blur imposes,
  that allows just 12 sectors, which is exactly the 12 information bits of `major` + CRC-4 with *no
  redundancy left for error correction*. Putting an uncorrected layer at the greatest range, where
  errors are most likely, is the wrong way round. The resolution is to spend sectors on parity
  rather than on range: **16 sectors, 8 information bits, rate 1/2, no CRC — validity comes from the
  code plus temporal agreement — and a range claim reduced to ~1.5×** (39 px target width, 98 px
  circumference, 6.1 px per sector).
- **Inner field: 64 binary cells** in an 8×8 field carrying `minor` + CRC-8 at rate ≈1/2. At a 59 px
  target width — 18 cm at 10 m on a 4K sensor — a field spanning 0.8 of the width gives a 5.9 px
  pitch, workable at blur sigma 3. For comparison, v3's 9×8 field at the same target width gives a
  3.3 px pitch with ~2.7 px primitives, which is precisely what the blur sweep above shows being
  destroyed. **Monochrome, not colour** — see below.

### 4.2.1 Why not colour

An earlier draft of this proposal made four-colour cells (cyan/magenta/yellow/black, 2 bits per
cell) the primary path, following NaviLens. That was wrong, for three reasons:

- **Chroma is the first thing the capture chain discards, not the last.** A Bayer sensor samples red
  and blue at quarter density, and a video pipeline almost always delivers 4:2:0 — chroma halved in
  both directions. At the long-range limit, where the budget is tightest, the colour channel has
  half the resolution of the luma channel. Concretely at 59 px target width: 64 binary cells give a
  5.9 px real pitch, while 32 colour cells give a 7.8 px luma pitch but only ≈3.9 px of *effective
  chroma* pitch. Colour was supposed to buy robustness by doubling cell size; it halves it instead.
- **Colour buys capacity, which is the one thing this format does not need.** The payload is 24 bits.
  Section 7 states that the slack is the entire budget for range and blur robustness — spending it
  on capacity contradicts the format's own design principle. Low-light venues make this worse:
  sensor gain amplifies chroma noise far more than luma noise.
- **Cost, durability and IP.** Colour printing costs more, fades faster under UV, dies on a
  black-and-white photocopy, and sits much closer to NaviLens's patented ddTag.

Colour stays available as an **optional capacity extension to be measured, not assumed** — if a
future profile ever needs more than 24 bits at short range, it can be evaluated then, against a
blur-and-chroma-aware benchmark rather than on the intuition that "chroma survives blur".

### 4.3 Error correction

Keep the existing principle from `docs/training/model-training.md` — **a model may propose
detections and symbol probabilities but never bypasses deterministic validation**.

- Soft-decision decoding, not hard bits: the decoder emits per-cell class log-likelihoods, fed to a
  BCH or RS code with Chase-2 style soft trials over the least-reliable positions. v3's
  erasure-aware RS path in `packages/core/src/reed-solomon.ts` is the starting point.
- **Temporal agreement replaces CRC bits.** The inner field's CRC shrinks from v3's 16 bits to 8,
  and the outer ring carries none at all — requiring two consecutive frames to agree turns a
  1-in-256 false accept into 1-in-65536 at zero cost in printed area, and printed area is the scarce
  resource here. This matters more than anywhere else in the design: announcing the wrong exhibit to
  someone who cannot visually verify it is the format's most serious failure mode, so no single
  frame may ever be trusted on its own.

### 4.4 Detection and decoding

Replace Otsu + connected components with a small learned detector:

- A compact fully-convolutional network over a 2–3 level pyramid, emitting a centre heatmap plus
  ellipse parameters. Trained on synthetic degraded frames; sized for on-device inference
  (target: a few MFLOPs per frame at QVGA, WebGL/WASM/CoreML/NNAPI backends).
- Ring and field sampling along the fitted ellipse, then a small 1D network producing per-cell class
  probabilities → soft ECC → CRC.
- Manual anchor selection stays as the diagnostic fallback it is today.

### 4.5 Multi-frame evidence fusion — the highest-leverage change

The user cannot produce one good frame, but in two seconds they produce ~60 frames with *different*
blur kernels and poses. Accumulate per-bit log-likelihood ratios across a track (extending
`packages/tracking`), attempt decode each frame, accept on CRC plus temporal agreement.

This makes the system decode from an ensemble of individually-undecodable frames. It is the change
that most directly addresses "the user cannot aim", and it requires no format change at all.

### 4.6 Latency is a robustness parameter, not a comfort feature

A blind user who is made to wait does not know what to do, so they move — which produces the motion
blur that causes the wait. **Latency and blur are the same problem, coupled in a loop**, and a
design that treats speed as a separate "performance" concern will keep paying for it in robustness.

Quantitatively: at the measured 230 ms per attempt, a user panning at a mild 20°/s sweeps 4.6°
between attempts — about 88 px of target displacement at 1080p — while accumulating ~13 px of motion
blur inside each 1/30 s exposure. The current cadence guarantees the failure mode the format exists
to avoid.

**Measured stage timings** (desktop V8, median of 7 runs; a phone in JS is 3–10× slower):

```
1280x960 frame, 320px target
  detectClassicalTargets                 20.0 ms   (50 fps)
  rectifyFromCorrespondences (800x800)   41.2 ms   (24 fps)
  decodeRectifiedTarget                 175.6 ms   ( 5.7 fps)
  TOTAL                                 236.9 ms   ( 4.2 fps)

Detection cost scales with frame area (2.6 ms at 320x240, 21.8 ms at 1920x1440);
rectify and decode do not depend on the input frame at all.
```

Detection — the part that looked expensive — is not the problem. **Decoding is 75% of the budget,
and it is spent on an arbitrary constant.** The canonical rectification size is hard-coded to
800×800 at three call sites (`apps/webcam-lab/src/main.ts:380` and `:556`,
`packages/benchmarking/src/pipeline.ts:48`). That is 640,000 samples to recover 72 bits — roughly
9,000 pixels per bit — for a target that may only have been 100 px wide in the source frame, so most
of those samples are interpolated from data that was never captured.

Sweeping the canonical size on the same scenes:

```
source 320px target        rectify    decode     total    result
  800px canonical           45.7ms   238.2ms   283.9ms   DECODED
  400px canonical           17.4ms    48.4ms    65.8ms   DECODED
  200px canonical            3.5ms    15.6ms    19.1ms   DECODED
  100px canonical            0.7ms     8.7ms     9.4ms   DECODED

Same pattern at 500px, 160px and 100px source widths: still DECODED at 100px canonical.
```

A **~25× latency reduction with no observed loss of decode success**, turning 230 ms into ~30 ms
end-to-end including detection — from 4 fps to above 30 fps. The caveat is real and must be tested
before the constant is changed: these are noiseless synthetic scenes, and a smaller canonical image
discards oversampling margin that may well be earning its keep under blur and noise. The honest
conclusion is not "set it to 100" but **"800×800 is an unexamined constant that dominates latency,
and the right value is adaptive to the detected target size"** — which Phase 0's degraded benchmark
is exactly the tool to determine.

**Architectural rule this implies:** split the guidance loop from the identification loop. Presence
and bearing come from the beacon on *every* frame and drive audio within ~50 ms, the threshold below
which human closed-loop aiming stays stable. Identification accumulates in the background (§4.5) and
never blocks the guidance. Silence is what makes a blind user drift; continuous feedback is what
lets them hold still, and holding still is what removes the blur. The layered format of §4.1 exists
partly to make this split possible.

## 5. Proposed sequencing

**Phase 0 — make the benchmark honest. Do this first, before any v4 design work.**
Extend `packages/benchmarking/src/scene.ts` beyond its pure geometric warp: motion blur (linear and
rotational), defocus, sensor noise, illumination gradients, print MTF and dot gain, partial
occlusion, background clutter. Without this, v4 cannot be evaluated and the repo's current numbers
remain misleading. The blur/noise probes used for section 2 are throwaway scripts and should be
rebuilt properly here.

**Phase 0b — take the free 25× latency win.** Make the canonical rectification size adaptive to the
detected target size instead of a hard-coded 800×800, and measure the accuracy cost on the Phase 0
degraded scenes. This needs no format change, no model, and no new package; it is the cheapest
robustness improvement available in the whole proposal, because latency buys back blur (§4.6).

**Phase 1 — fix the detector, without touching the format.**
The measurements show detection, not decoding, is what fails under blur. A blur-robust detector on
the *existing* v3 target should recover a large part of the gap. Doing this first tells us how much
of the problem is really the format.

**Phase 2 — v4 geometry.** Only if Phase 1 shows the format itself is limiting. Beacon +
scale-graded ring and field, monochrome throughout (§4.2.1).

**Phase 3 — learned codesign.** Differentiable degradation model, jointly optimise pattern and
decoder (DeepFormableTag/Ninja Codes recipe). This is the research bet; it should sit on top of a
working hand-designed v4, not replace it.

**Phase 4 — multi-frame fusion and the split guidance/identification loops** (§4.5, §4.6), wired to
`docs/accessibility/guidance-events.md`.

Phases 0, 0b, 1 and 4 deliver most of the practical benefit and involve no format change. That ordering
is deliberate: it defers the expensive, IP-sensitive, hard-to-reverse decision until the cheap
experiments have told us whether it is necessary.

## 6. Risks and open questions

- **Intellectual property — the most serious risk.** Any cell grid framed by a detection border, used
  for long-range accessibility scanning, sits near NaviLens's ddTag, which is patented and
  commercially deployed in this exact market. Dropping colour (§4.2.1) reduces but does not remove
  that proximity. CCTag, RUNETag and Fractal Markers must also be reviewed, since the proposed
  beacon annulus and scale-graded layers draw on them directly.
  `docs/research/prior-art-notes.md` explicitly disclaims having done a freedom-to-operate analysis;
  before Phase 2 commits to a printed geometry, that analysis needs to be real, not a
  design-differentiation argument.
- **`docs/research/prior-art-notes.md` is stale.** It states OCTarget "intentionally avoids …
  concentric rings", but v3's own specification already defines bullseye anchors with a dark ring,
  light annulus and dark core. The document needs correcting regardless of the v4 decision.
- **Cell pitch is tight.** 64 monochrome cells at a 59 px target width leave a 5.9 px pitch against a
  blur sigma of 3 — workable, but with little margin. If Phase 0 measurement shows this does not
  hold, the response is to cut information bits (a shorter CRC, leaning harder on temporal
  agreement) or to accept a shorter nominal range, **not** to shrink the cells.
- **On-device inference** across browser, Node, React Native and Expo is a real portability
  constraint; `@octarget/core` and `@octarget/decoder` must remain dependency-free and DOM-free, so
  any model runtime belongs behind the detector adapter boundary.
- **No training data or models are distributed** (see licensing in `README.md`); a synthetic-only
  training path, per `docs/training/synthetic-data.md`, is assumed.
- **v4 would be a breaking format change.** v3 is experimental and explicitly not archival, so this
  is permitted, but printed targets already in the field would stop decoding.

## 7. What this proposal deliberately rejects

- Deblurring the frame before detection. It inverts an unknown, spatially varying kernel and costs
  more than it returns; design the pattern to survive the blur instead.
- Raising payload capacity. The requirement dropped to 24 bits; that slack is the entire budget for
  range and blur robustness and should not be spent elsewhere.
- Keeping 72 small cells. At the distances this format targets they fall below the resolution limit
  before the landmarks do.
