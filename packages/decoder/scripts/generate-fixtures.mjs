import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { fileURLToPath, URL } from "node:url";
import { encodeTarget } from "../../core/dist/index.js";
import { encodePortableGraymap, renderRectifiedFixture } from "../dist/testing/index.js";

const fixtureDirectory = fileURLToPath(new URL("../fixtures/", import.meta.url));

const definitions = [
  {
    name: "id-namespace-7-identifier-42-clean",
    target: encodeTarget({
      payload: { type: "id", namespace: 7, identifier: 42n },
      errorCorrection: "high"
    }),
    options: { width: 480, height: 480, seed: 1 }
  },
  {
    name: "compact-museum-object-1234-degraded",
    target: encodeTarget({
      payload: {
        type: "compact-url",
        resolver: "museum",
        identifier: "object-1234"
      },
      errorCorrection: "maximum"
    }),
    options: {
      width: 800,
      height: 800,
      contrast: 0.62,
      noiseAmplitude: 12,
      blurRadius: 1,
      horizontalIllumination: 70,
      verticalIllumination: -35,
      seed: 20260723
    }
  }
];

await mkdir(fixtureDirectory, { recursive: true });
const manifest = [];
for (const definition of definitions) {
  const fixture = renderRectifiedFixture(definition.target, definition.options);
  const bytes = encodePortableGraymap(fixture.image);
  const filename = `${definition.name}.pgm`;
  await writeFile(new URL(`../fixtures/${filename}`, import.meta.url), bytes);
  manifest.push({
    filename,
    sha256: createHash("sha256").update(bytes).digest("hex"),
    payload:
      definition.target.payload.type === "id"
        ? {
            ...definition.target.payload,
            identifier: definition.target.payload.identifier.toString()
          }
        : definition.target.payload,
    errorCorrection: definition.target.errorCorrection,
    symbols: definition.target.symbols.length,
    fixture: fixture.metadata
  });
}
await writeFile(
  new URL("../fixtures/manifest.json", import.meta.url),
  `${JSON.stringify({ format: "octarget-rectified-fixtures-v0", fixtures: manifest }, null, 2)}\n`,
  "utf8"
);
