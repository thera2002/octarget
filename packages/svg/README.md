# @octarget/svg

Deterministic vector renderer for experimental OCTarget v2.

```ts
import { encodeTarget } from "@octarget/core";
import { renderTargetSvg } from "@octarget/svg";

const encoded = encodeTarget({
  payload: { type: "id", namespace: 1, identifier: 1234n }
});
const svg = renderTargetSvg(encoded, { physicalWidthMm: 180 });
```

Machine geometry uses only SVG vector primitives. Labels are optional and are
outside the decoded region.
