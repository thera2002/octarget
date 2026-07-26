# Guidance events

`@octarget/tracking` emits structured state rather than speech, vibration, or
navigation side effects. Applications map this state to the feedback appropriate
for their users and platform.

Guidance and identification are separate loops. `GuidanceSession` tracks target
position and emits immediate `target-acquired` / `target-lost` events, plus a
left/center/right direction on every valid detection. `ScanSession` receives
only payload samples from one guidance track and continues to require ECC/CRC
validation before it identifies a target.

The current event vocabulary is deliberately small:

- `approach` is emitted once when a constellation is found but its projected
  size is below the configured sampling threshold, or when several usable
  frames still cannot validate a payload. It carries the measured target width
  for the undersampled case.
- `identified` is emitted once after the configured number of evidence frames
  has been fused and the resulting payload passes both error correction and
  CRC validation.

Updates also expose the phases `searching`, `guiding`, `confirming`,
`identified`, and `lost`. A user interface should rate-limit repeated spoken or
haptic feedback, announce acquisition promptly, and reserve identity content
for `identified`. Directional correction is camera-relative; distance in
physical units and navigation instructions remain future work and must not be
inferred from this API.
