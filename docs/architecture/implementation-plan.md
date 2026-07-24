# Initial implementation record

At inspection time the repository contained only `docs/initial-prompt.md`.
There was no existing code, configuration, license, or asset to preserve.

Decisions for Phase 0–1:

- pnpm workspace with strict project-reference TypeScript;
- ES2022 ESM and Node.js 20 minimum only for the CLI;
- dependency-free portable core;
- Reed–Solomon over GF(256), primitive polynomial `0x11d`;
- CRC-32C for integrity, not authentication;
- repeated bootstrap header followed by interleaved protected bytes;
- a low-discrepancy payload-cell sequence without an underlying module grid;
- explicit long-range ID capacity limits instead of silently truncating data;
- deterministic SVG with three-decimal canonical geometry;
- property-based tests plus a SHA-256 golden rendering digest.

Assumptions:

- the experimental format may change after benchmark results;
- short resolver tokens are preferable to embedded URLs;
- canonical symbol observations are already geometrically rectified;
- erasure-aware and genuinely probabilistic ECC are later decoder work;
- print and camera performance claims require measured datasets.
