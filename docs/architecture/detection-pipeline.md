# Detection pipeline

The platform-neutral pipeline is:

```text
ImageFrame → pyramid → detector adapter → six keypoints
→ classical landmark refinement → robust homography
→ canonical grayscale image → soft cell samples
→ quality-gated single-frame decode or multi-frame fusion → Reed–Solomon → CRC-16 → typed payload
```

At least four high-confidence bullseye anchors initialize a homography.
RANSAC rejects inconsistent observations; five or six points refine the fit and
produce reprojection, occlusion, and deformation diagnostics.

`@octarget/detector` provides the deterministic front of this pipeline:
grayscale conversion, Otsu thresholding, connected components, local bullseye
topology scoring, and complete six-anchor geometric verification. `@octarget/tracking`
accepts the corresponding soft samples after rectification. A frame with high
constellation confidence, high mean cell confidence, sufficient outline
contrast, and a valid canonical decode is accepted immediately. Other usable
observations have their probabilities fused across up to three frames before
calling the canonical decoder. It emits a rate-limited approach event for
undersampling or non-confirmation, and an identified event only after ECC and
CRC validation.

Geometry alone is not an acceptance criterion: a candidate must also match the
six expected bullseye signatures in its projectively normalized coordinate
system. At sufficient projected size, the detector additionally measures ink at
the expected payload-cell lattice as a diagnostic. Payload evidence never
vetoes constellation acquisition: this keeps long-range detection stable while
leaving close-range identity validation to the decoder and tracker. Repeated
architectural patterns are rejected by the topological signature check rather than by an
unreliable attempt to decode detail at acquisition time.

The baseline does not yet support partial constellations, learned inference,
local contour refinement, or cross-target re-identification. Geometry, raster
rectification, and canonical decoding remain independently testable, and the
webcam laboratory retains manual observations for diagnostic comparison.
