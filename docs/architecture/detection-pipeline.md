# Detection pipeline

The platform-neutral pipeline is:

```text
ImageFrame → pyramid → detector adapter → six keypoints
→ classical landmark refinement → robust homography
→ canonical grayscale image → soft cell samples
→ multi-frame fusion → Reed–Solomon → CRC-32C → typed payload
```

At least four high-confidence semantic landmarks initialize a homography.
RANSAC rejects inconsistent observations; five or six points refine the fit and
produce reprojection, occlusion, and deformation diagnostics.

`@octarget/detector` now provides the first deterministic implementation of the
front of this pipeline: grayscale conversion, Otsu thresholding, connected
components, coarse shape scoring, and complete six-landmark geometric
verification. It is suitable for local live candidate acquisition and synthetic
test oracles. It does not yet support partial constellations, learned inference,
local contour refinement, temporal tracking, or multi-frame fusion. Geometry,
raster rectification, and canonical decoding remain independently testable, and
the webcam laboratory retains manual observations for diagnostic comparison.
