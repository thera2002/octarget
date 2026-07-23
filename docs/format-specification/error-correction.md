# Error correction and integrity

Version 0 uses systematic Reed–Solomon coding over GF(256), primitive polynomial
`x⁸ + x⁴ + x³ + x² + 1` (`0x11d`), with generator roots beginning at α⁰.

| Level   | Parity bytes | Maximum unknown byte errors |
| ------- | -----------: | --------------------------: |
| medium  |           16 |                           8 |
| high    |           24 |                          12 |
| maximum |           32 |                          16 |

The bound assumes correctly delimited codewords and no erasure hints. Adjacent
logical bits are dispersed through a deterministic permutation before placement.
CRC-32C (Castagnoli) detects residual corruption and framing mistakes. CRC is
not authentication and does not protect against intentional modification.

The soft-symbol API currently converts calibrated probabilities to hard bits
and reports uncertainty. Erasure-aware or soft-decision Reed–Solomon is planned
for the canonical decoder phase and is a documented v0 implementation limit.
