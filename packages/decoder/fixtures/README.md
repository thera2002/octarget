# Rectified decoder fixtures

These binary PGM files are deterministic Phase 2 regression inputs. They contain
only canonical payload geometry, not photographs or third-party assets.

Regenerate them after building the workspace:

```bash
pnpm --filter @octarget/decoder fixtures:generate
```

`manifest.json` records payload ground truth, degradation parameters, symbol
counts, and SHA-256 digests. Tests load the checked-in bytes, verify their
digests, and decode them through the public raster API.
