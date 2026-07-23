# Detection pipeline

The planned platform-neutral pipeline is:

```text
ImageFrame → pyramid → detector adapter → six keypoints
→ classical landmark refinement → robust homography
→ canonical grayscale image → soft cell samples
→ multi-frame fusion → Reed–Solomon → CRC-32C → typed payload
```

At least four high-confidence semantic landmarks initialize a homography.
RANSAC rejects inconsistent observations; five or six points refine the fit and
produce reprojection, occlusion, and deformation diagnostics. No detector model
or classical detector is included in Phase 1, and no API reports synthetic
detections as successful results.
