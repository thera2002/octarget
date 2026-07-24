import { mkdir, writeFile } from "node:fs/promises";
import { URL, fileURLToPath } from "node:url";
import { runDistanceSweep } from "../dist/index.js";

const reportsDirectory = fileURLToPath(new URL("../reports/", import.meta.url));
await mkdir(reportsDirectory, { recursive: true });

const points = runDistanceSweep();

console.table(
  points.map((point) => ({
    "width (px)": point.targetWidthPx,
    detected: point.detected,
    landmarks: point.landmarksFound,
    "landmark err (px)":
      point.meanLandmarkErrorPx === undefined ? "-" : point.meanLandmarkErrorPx.toFixed(2),
    decoded: point.decoded
  }))
);

await writeFile(
  new URL("../reports/distance-sweep.json", import.meta.url),
  `${JSON.stringify(
    { format: "octarget-distance-sweep-v1", generatedAt: new Date().toISOString(), points },
    null,
    2
  )}\n`,
  "utf8"
);
