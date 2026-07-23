# Payload profiles

## ID

The ID payload is exactly ten bytes: a 16-bit namespace followed by an unsigned
64-bit identifier. This is the preferred v0 profile for range and reliability.

## Compact URL

Compact URL payloads contain a one-byte resolver byte length, 1–12 UTF-8 bytes,
a one-byte identifier byte length, and 1–24 UTF-8 bytes. They do not contain a
trusted URL. Applications resolve them through an explicit registry and decide
whether to present or open the resulting HTTP(S) URL.

Text and raw-binary profiles are reserved but unsupported in Phase 1. Calls must
not encode them under another profile. Future profiles require a format revision
or an explicitly compatible profile code.
