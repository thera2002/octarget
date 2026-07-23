# Geometry and rectification

`@octarget/geometry` owns projective mathematics without image or platform
dependencies. It provides normalized weighted least-squares homography
estimation, deterministic RANSAC, inversion, projection, reprojection error, and
quadrilateral validation.

`@octarget/vision` owns raster resampling. It uses inverse projective mapping and
bilinear interpolation over packed `gray8`, `rgb8`, or `rgba8` buffers. The
rectified output can be passed structurally to `@octarget/decoder` without a
copy or framework adapter.

Two rectification entry points are available:

- four ordered corners for synthetic tests or regions with known boundaries;
- four or more semantic point observations with canonical coordinates.

The webcam laboratory uses semantic points because OCTarget deliberately has no
continuous outer border. Its guided workflow selects all six landmark centers
in canonical order and fits an overdetermined homography. The crescent click is
the center of its implied outer circle, not the centroid of the dark ink. The
observations map directly to the canonical landmark definitions used by a
future automatic detector.

Manual landmark selection establishes only a coarse projective transform. The
decoder therefore performs a bounded, deterministic residual similarity search
after rectification. Its objective samples the printed outlines shared by the
zero (hollow) and one (filled) states, so it does not use encoded payload data
to choose the alignment. The resulting offset and outline contrast are exposed
in sampling diagnostics. Translation and uniform scale are refined while the
projective homography remains fixed. It corrects small click and rasterization errors; it
cannot recover information lost when individual cells are optically blurred.

Synthetic end-to-end tests project a canonical raster into a perspective camera
frame, recover it from semantic landmarks, resample it, and require successful
ECC and CRC-validated decoding.
