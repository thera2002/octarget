# System overview

OCTarget preserves a strict boundary between three problems:

1. low-frequency constellation detection;
2. semantic landmark localization and projective geometry;
3. high-frequency payload sampling and deterministic decoding.

The current implementation covers canonical format encoding and decoding,
classical six-landmark candidate detection, geometry, rectification, and
platform-neutral multi-frame evidence fusion. Detector adapters remain outside
the portable packages. Neither the format nor the public scanner API will
depend on a particular inference engine.

## Package direction

```text
applications ──> cli / web preview
                     │
                     v
                   svg ──> core
                            ^
camera adapters ──> detector ──> vision + geometry ──> decoder ──> tracking ──> core
future learned detector ────────────────────────────────────────────────────────┘
```

Dependencies only point toward portable packages. `core` owns the binary format
and canonical layout but has no rendering, camera, framework, filesystem, or
network behavior. `decoder` owns rectified raster normalization and soft symbol
sampling. `detector` owns deterministic frame candidate extraction and semantic
landmark hypotheses. `tracking` owns evidence accumulation and scan lifecycle
events; it depends only on `core` and receives decoder samples through its
public data types. `geometry` and `vision` own projective estimation and raster
rectification. `svg` renders an already encoded target. `cli` supplies Node I/O
through an injected interface, which also makes it testable.

The target name is concentrated in package metadata, constants, documentation,
and family bytes so it can be replaced deliberately in a future format version.
