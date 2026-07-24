import { mkdir, writeFile } from "node:fs/promises";
import { URL, fileURLToPath } from "node:url";
import { runDistanceSweep, runOffCenterSweep, runRollSweep, runShearSweep } from "../dist/index.js";

const reportsDirectory = fileURLToPath(new URL("../reports/", import.meta.url));
await mkdir(reportsDirectory, { recursive: true });

const sweeps = {
  distance: runDistanceSweep(),
  shear: runShearSweep(),
  roll: runRollSweep(),
  offCenter: runOffCenterSweep()
};

for (const [name, points] of Object.entries(sweeps)) {
  console.log(`--- ${name} ---`);
  console.table(
    points.map((point) => ({
      ...point,
      meanLandmarkErrorPx:
        point.meanLandmarkErrorPx === undefined ? "-" : point.meanLandmarkErrorPx.toFixed(2)
    }))
  );
}

await writeFile(
  new URL("../reports/robustness-sweeps.json", import.meta.url),
  `${JSON.stringify(
    { format: "octarget-robustness-sweeps-v1", generatedAt: new Date().toISOString(), sweeps },
    null,
    2
  )}\n`,
  "utf8"
);
