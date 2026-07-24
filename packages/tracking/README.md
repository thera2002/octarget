# `@octarget/tracking`

Platform-neutral state machine for OCTarget scan sessions. It accepts detected
frame observations and soft payload samples, accumulates independent evidence,
and emits rate-limited `approach` and CRC-validated `identified` events.

It has no camera, DOM, rendering, or platform dependency. Camera adapters own
frame acquisition and pass observations into a session.
