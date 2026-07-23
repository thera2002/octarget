# Node.js integration

The core and SVG APIs run in Node.js 20+. File output remains application code:

```ts
import { writeFile } from "node:fs/promises";
import { encodeTarget } from "@octarget/core";
import { renderTargetSvg } from "@octarget/svg";

const target = encodeTarget({
  payload: { type: "id", namespace: 1, identifier: 1234n }
});
await writeFile("target.svg", renderTargetSvg(target), "utf8");
```

The CLI uses exclusive creation and will not overwrite an existing file.

`@octarget/decoder` also accepts Node-owned `Uint8Array` buffers. Image-file
parsing remains an adapter responsibility; the package deliberately avoids
binding its API to a PNG, JPEG, webcam, or native imaging dependency.
