# @octarget/core

Portable, deterministic primitives for experimental OCTarget format version 2.
The package has no Node.js, DOM, React, or native-mobile dependency.

```ts
import { decodeTargetSymbols, encodeTarget } from "@octarget/core";

const target = encodeTarget({
  payload: { type: "id", namespace: 7, identifier: 42n }
});

const decoded = decodeTargetSymbols(target.symbols);
```

Format v2 is experimental and may change after visual benchmarking.
