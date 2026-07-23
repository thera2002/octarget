# Error correction and integrity

Version 0 uses systematic Reed–Solomon coding over GF(256), primitive polynomial
`x⁸ + x⁴ + x³ + x² + 1` (`0x11d`), with generator roots beginning at α⁰.

| Level   | Parity bytes | Maximum unknown byte errors |
| ------- | -----------: | --------------------------: |
| medium  |           16 |                           8 |
| high    |           24 |                          12 |
| maximum |           32 |                          16 |

With known erasures, successful recovery requires `2 × unknown errors + erasures
≤ parity bytes`. Adjacent logical bits are dispersed through a deterministic
permutation before placement. CRC-32C (Castagnoli) detects residual corruption
and framing mistakes. CRC is not authentication and does not protect against
intentional modification.

The soft-symbol API uses maximum-probability hard decisions and converts only
strongly ambiguous observations into byte erasures. It is erasure-aware, not a
full soft-decision Reed–Solomon decoder; probability fusion should occur before
ECC when multiple frames are available.
