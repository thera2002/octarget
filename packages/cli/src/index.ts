import { encodeTarget, type EncodeTargetInput } from "@octarget/core";
import { renderTargetSvg, type RenderTargetSvgOptions } from "@octarget/svg";

export interface CliIo {
  readonly writeFile: (path: string, content: string) => Promise<void>;
  readonly stdout: (message: string) => void;
  readonly stderr: (message: string) => void;
}

/** Runs the long-range v2 target encoder against injected I/O. */
export async function runCli(arguments_: readonly string[], io: CliIo): Promise<number> {
  try {
    if (arguments_.length === 0 || arguments_.includes("--help") || arguments_.includes("-h")) {
      io.stdout(HELP);
      return 0;
    }
    const [command, ...rest] = arguments_;
    if (command !== "encode") throw new CliUsageError(`Unknown command: ${command ?? ""}`);
    const flags = parseFlags(rest);
    const page = parsePage(flags.get("page"));
    const input: EncodeTargetInput = {
      payload: {
        type: "id",
        namespace: integer(flags.get("namespace") ?? "0", "namespace", 0xff),
        identifier: unsignedBigInt(required(flags, "identifier"), "identifier", 0xffffn)
      }
    };
    const options: RenderTargetSvgOptions = {
      physicalWidthMm: positiveNumber(
        flags.get("width-mm") ?? (page === "a4-portrait" ? "190" : "180")
      ),
      ...(page === undefined ? {} : { page }),
      includeHumanLabel: flags.has("label"),
      ...(flags.has("label") ? { label: required(flags, "label") } : {}),
      includeCropMarks: flags.has("crop-marks"),
      includePrintTestMarks: flags.has("print-test-marks"),
      polarity: flags.has("inverted") ? "light-on-dark" : "dark-on-light",
      includeMetadata: flags.has("metadata")
    };
    await io.writeFile(required(flags, "output"), renderTargetSvg(encodeTarget(input), options));
    io.stdout(`Wrote experimental OCTarget v2 to ${required(flags, "output")}\n`);
    return 0;
  } catch (error) {
    io.stderr(`${error instanceof Error ? error.message : String(error)}\n`);
    return 1;
  }
}

class CliUsageError extends Error {
  public constructor(message: string) {
    super(`${message}\nRun octarget --help for usage.`);
  }
}

function parseFlags(arguments_: readonly string[]): Map<string, string> {
  const flags = new Map<string, string>();
  const booleanFlags = new Set(["crop-marks", "print-test-marks", "inverted", "metadata"]);
  const valueFlags = new Set(["namespace", "identifier", "output", "width-mm", "page", "label"]);
  for (let index = 0; index < arguments_.length; index += 1) {
    const argument = arguments_[index];
    if (!argument?.startsWith("--"))
      throw new CliUsageError(`Expected an option, received: ${argument ?? ""}`);
    const name = argument.slice(2);
    if (flags.has(name)) throw new CliUsageError(`Duplicate option: --${name}`);
    if (!booleanFlags.has(name) && !valueFlags.has(name)) {
      throw new CliUsageError(`Unknown option: --${name}`);
    }
    if (booleanFlags.has(name)) flags.set(name, "true");
    else {
      const value = arguments_[index + 1];
      if (value === undefined || value.startsWith("--"))
        throw new CliUsageError(`Missing value for --${name}`);
      flags.set(name, value);
      index += 1;
    }
  }
  return flags;
}

function required(flags: ReadonlyMap<string, string>, name: string): string {
  const value = flags.get(name);
  if (value === undefined || value.length === 0)
    throw new CliUsageError(`Missing required option --${name}`);
  return value;
}

function integer(value: string, name: string, maximum: number): number {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > maximum)
    throw new CliUsageError(`${name} must be 0–${maximum}`);
  return parsed;
}

function unsignedBigInt(value: string, name: string, maximum: bigint): bigint {
  try {
    const parsed = BigInt(value);
    if (parsed < 0n || parsed > maximum) throw new RangeError();
    return parsed;
  } catch {
    throw new CliUsageError(
      `${name} must be an unsigned integer no greater than ${maximum.toString()}`
    );
  }
}

function positiveNumber(value: string): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) throw new CliUsageError("width-mm must be positive");
  return parsed;
}

function parsePage(value: string | undefined): RenderTargetSvgOptions["page"] {
  if (value === undefined) return undefined;
  if (value === "a4") return "a4-portrait";
  throw new CliUsageError("page must be a4");
}

export const HELP = `OCTarget experimental v2 long-range ID encoder

Usage:
  octarget encode --namespace <0..255> --identifier <0..65535> --output <path> [options]

Options:
  --width-mm <number>      Physical width (default: 180)
  --page a4                Center the target on A4 portrait
  --label <text>           Add a human-readable caption
  --crop-marks             Add crop marks outside the machine region
  --print-test-marks       Add print diagnostics
  --inverted               Render white on black
  --metadata               Add deterministic SVG metadata
  -h, --help               Show this help
`;
