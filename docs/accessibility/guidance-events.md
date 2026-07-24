# Guidance events

`@octarget/tracking` emits structured, rate-limited state rather than speech,
vibration, or navigation side effects. Applications map this state to the
feedback appropriate for their users and platform.

The current event vocabulary is deliberately small:

- `approach` is emitted once when a constellation is found but its projected
  size is below the configured sampling threshold, or when several usable
  frames still cannot validate a payload. It carries the measured target width
  for the undersampled case.
- `identified` is emitted once after the configured number of evidence frames
  has been fused and the resulting payload passes both error correction and
  CRC validation.

Updates also expose the phases `searching`, `confirming`, `identified`, and
`lost`. A user interface should avoid repeating feedback on every video frame:
announce acquisition, then ask the user to approach or hold steady, and make a
distinct success announcement only for `identified`. Directional correction,
distance estimation in physical units, and navigation instructions remain
future work and must not be inferred from this API.
