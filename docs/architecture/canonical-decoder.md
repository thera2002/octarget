# Canonical decoder

`@octarget/decoder` begins after geometric rectification. Its input is a
platform-neutral `gray8`, `rgb8`, or `rgba8` byte buffer representing the
canonical `1000 × 1000` coordinate system at any practical raster resolution.
It does not detect targets, estimate homographies, access cameras, or perform
network I/O.

The Phase 2 pipeline is:

```text
rectified buffer
→ packed grayscale
→ local illumination flattening
→ robust percentile normalization
→ canonical center/background sampling
→ binary probabilities and confidence
→ spatial deinterleaving
→ low-confidence byte erasures
→ Reed–Solomon correction
→ CRC-32C and typed payload validation
```

Local normalization subtracts a deterministic box mean and then stretches
black/white percentiles. Each cell compares a trimmed center mean with a robust
local background annulus. The output retains probabilities and confidence so
future multi-frame fusion can combine observations before ECC.

The initial calibration is tested against deterministic blur, noise, contrast,
illumination gradients, and localized occlusion. It is not a measured camera
calibration. Thresholds remain explicit options and must be benchmarked on
printed targets before the v0 geometry or probability model is stabilized.
