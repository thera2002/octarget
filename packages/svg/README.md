# @octarget/svg

Deterministic vector renderer for experimental OCTarget v3.

```ts
import { encodeTarget } from "@octarget/core";
import { renderTargetSvg } from "@octarget/svg";

const encoded = encodeTarget({
  payload: { type: "id", major: 1, minor: 1234n }
});
const svg = renderTargetSvg(encoded, { physicalWidthMm: 180 });
```

Machine geometry uses only SVG vector primitives. Labels are optional and are
outside the decoded region.
