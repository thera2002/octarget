# @octarget/decoder

Platform-neutral sampling and decoding for images that have already been
rectified into OCTarget's canonical square.

```ts
import { decodeRectifiedTarget } from "@octarget/decoder";

const result = decodeRectifiedTarget({
  width: 800,
  height: 800,
  format: "rgba8",
  data: cameraBuffer
});

if (result.decode.ok) console.log(result.decode.payload);
```

The package does not detect targets or estimate homographies. It performs
grayscale conversion, deterministic local illumination normalization, payload
cell sampling, probability estimation, erasure-aware ECC, and CRC validation.
