# @octarget/core

Portable, deterministic primitives for experimental OCTarget format version 0.
The package has no Node.js, DOM, React, or native-mobile dependency.

```ts
import { decodeTargetSymbols, encodeTarget } from "@octarget/core";

const target = encodeTarget({
  payload: { type: "id", namespace: 7, identifier: 42n },
  errorCorrection: "high"
});

const decoded = decodeTargetSymbols(target.symbols);
```

Format v0 is experimental and may change after visual benchmarking.
