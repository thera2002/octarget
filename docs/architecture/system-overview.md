# System overview

OCTarget preserves a strict boundary between three problems:

1. low-frequency constellation detection;
2. semantic landmark localization and projective geometry;
3. high-frequency payload sampling and deterministic decoding.

The current implementation covers canonical format encoding and decoding. A
future frame pipeline will pass platform-neutral typed image buffers through
detector adapters, robust geometry, rectification, symbol sampling, and tracking.
Neither the format nor the public scanner API will depend on a particular
inference engine.

## Package direction

```text
applications ──> cli / web preview
                     │
                     v
                   svg ──> core
                            ^
camera adapters ──> vision + geometry ──> decoder
future detector / tracking ──────────────┘
```

Dependencies only point toward portable packages. `core` owns the binary format
and canonical layout but has no rendering, camera, framework, filesystem, or
network behavior. `decoder` owns rectified raster normalization and soft symbol
sampling. `geometry` and `vision` own projective estimation and raster
rectification. `svg` renders an already encoded target. `cli` supplies Node I/O
through an injected interface, which also makes it testable.

The target name is concentrated in package metadata, constants, documentation,
and family bytes so it can be replaced deliberately in a future format version.
