# Guidance events

Future scanning packages will emit structured, rate-limited state rather than
speech, vibration, or navigation side effects. Applications can map events to
the feedback suitable for their users.

The event vocabulary will distinguish detection, directional correction,
distance, hold-steady, decoding, successful read, and target loss. Duplicate
reads must be suppressed per track, and a read event must only contain a
CRC-validated payload. Guidance must remain useful without requiring precise
initial camera aim. This phase generates targets only and emits no fabricated
camera guidance.
