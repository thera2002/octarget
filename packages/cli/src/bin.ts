#!/usr/bin/env node
import { writeFile } from "node:fs/promises";
import { runCli } from "./index.js";

const exitCode = await runCli(process.argv.slice(2), {
  writeFile: async (path, content) => {
    await writeFile(path, content, { encoding: "utf8", flag: "wx" });
  },
  stdout: (message) => process.stdout.write(message),
  stderr: (message) => process.stderr.write(message)
});

process.exitCode = exitCode;
