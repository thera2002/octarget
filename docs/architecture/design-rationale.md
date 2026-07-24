# Design rationale

Format v2 uses monochrome printing because contrast survives common printers,
photocopying, grayscale camera pipelines, color cast, and low illumination more
predictably than required color channels. Color can remain optional metadata in
a future experiment, never a prerequisite for recovery.

Detection and payload occupy separate regions because their optical requirements
conflict. Large outer landmarks produce low-frequency evidence at distance;
large central cells provide a compact reference after rectification. Payload
density must not silently weaken discovery range.

Six semantically different landmarks provide an asymmetric correspondence set.
Four can initialize a homography, while five or six allow outlier rejection,
confidence estimation, and tolerance of one or two missing observations. Their
different shapes, scales, rotations, and radii remove rotational and reflection
symmetry.

There is no continuous border and no regular QR-like outer grid. The separated
constellation preserves multiple independent blobs under cropping and occlusion,
avoids relying on a single perimeter contour, and remains visually distinct from
common square-bordered fiducials. The v2 payload uses a staggered, jittered field
with mixed primitives; it is not an outer finder structure.

Multiscale detection is essential: distant images expose only constellation
mass and orientation, medium-resolution images expose landmark identity and
geometry, and close images expose individual payload cells. A future detector
will therefore use an image pyramid rather than one fixed input scale.

Decoding is deterministic because neural output alone is not adequate evidence
for untrusted payload data. The protected packet has an explicit family,
version marker, fixed ID profile, Reed–Solomon parity, and CRC-16. A neural sampler may
contribute probabilities, but only the format decoder can return a payload.

Multi-frame fusion is part of the intended architecture because handheld camera
frames contain complementary sharpness, glare, and occlusion. Tracking will
combine log probabilities only after geometric and identity-consistency gates.

The eventual pipeline is hybrid: a compact neural model supplies broad recall
and semantic keypoints; classical refinement, robust homography estimation,
symbol sampling, ECC, and CRC supply precision, explainability, and independent
validation. The initial geometry is a hypothesis to benchmark, not a frozen
design.
