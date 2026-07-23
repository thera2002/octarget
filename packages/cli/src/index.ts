import { encodeTarget, type EncodeTargetInput, type ErrorCorrectionLevel } from "@octarget/core";
import { renderTargetSvg, type RenderTargetSvgOptions } from "@octarget/svg";

export interface CliIo {
  readonly writeFile: (path: string, content: string) => Promise<void>;
  readonly stdout: (message: string) => void;
  readonly stderr: (message: string) => void;
}

/**
 * Runs the CLI against injected I/O and returns a process-compatible exit code.
 * File overwrite policy is supplied by the Node entry point's I/O adapter.
 */
export async function runCli(arguments_: readonly string[], io: CliIo): Promise<number> {
  try {
    if (arguments_.length === 0 || arguments_.includes("--help") || arguments_.includes("-h")) {
      io.stdout(HELP);
      return 0;
    }
    const [command, ...rest] = arguments_;
    if (command !== "encode") throw new CliUsageError(`Unknown command: ${command ?? ""}`);
    const flags = parseFlags(rest);
    const profile = required(flags, "profile");
    const output = required(flags, "output");
    const page = parsePage(flags.get("page"));
    const errorCorrection = parseEcc(flags.get("ecc") ?? "high");
    const input: EncodeTargetInput =
      profile === "id"
        ? {
            payload: {
              type: "id",
              namespace: integer(flags.get("namespace") ?? "0", "namespace", 0xffff),
              identifier: unsignedBigInt(required(flags, "identifier"), "identifier")
            },
            errorCorrection
          }
        : profile === "compact-url"
          ? {
              payload: {
                type: "compact-url",
                resolver: required(flags, "resolver"),
                identifier: required(flags, "identifier")
              },
              errorCorrection
            }
          : (() => {
              throw new CliUsageError("profile must be id or compact-url");
            })();
    const renderOptions: RenderTargetSvgOptions = {
      physicalWidthMm: positiveNumber(
        flags.get("width-mm") ?? (page === "a4-portrait" ? "190" : "180"),
        "width-mm"
      ),
      ...(page === undefined ? {} : { page }),
      includeHumanLabel: flags.has("label"),
      ...(flags.has("label") ? { label: required(flags, "label") } : {}),
      includeCropMarks: flags.has("crop-marks"),
      includePrintTestMarks: flags.has("print-test-marks"),
      polarity: flags.has("inverted") ? "light-on-dark" : "dark-on-light",
      includeMetadata: flags.has("metadata")
    };
    const target = encodeTarget(input);
    await io.writeFile(output, renderTargetSvg(target, renderOptions));
    io.stdout(`Wrote experimental OCTarget v1 to ${output}\n`);
    return 0;
  } catch (error) {
    io.stderr(`${error instanceof Error ? error.message : String(error)}\n`);
    return 1;
  }
}

class CliUsageError extends Error {
  public constructor(message: string) {
    super(`${message}\nRun octarget --help for usage.`);
    this.name = "CliUsageError";
  }
}

function parseFlags(arguments_: readonly string[]): Map<string, string> {
  const flags = new Map<string, string>();
  const booleanFlags = new Set(["crop-marks", "print-test-marks", "inverted", "metadata"]);
  for (let index = 0; index < arguments_.length; index += 1) {
    const argument = arguments_[index];
    if (!argument?.startsWith("--")) {
      throw new CliUsageError(`Expected an option, received: ${argument ?? ""}`);
    }
    const name = argument.slice(2);
    if (flags.has(name)) throw new CliUsageError(`Duplicate option: --${name}`);
    if (booleanFlags.has(name)) {
      flags.set(name, "true");
      continue;
    }
    const value = arguments_[index + 1];
    if (value === undefined || value.startsWith("--")) {
      throw new CliUsageError(`Missing value for --${name}`);
    }
    flags.set(name, value);
    index += 1;
  }
  return flags;
}

function required(flags: ReadonlyMap<string, string>, name: string): string {
  const value = flags.get(name);
  if (value === undefined || value.length === 0) {
    throw new CliUsageError(`Missing required option --${name}`);
  }
  return value;
}

function parseEcc(value: string): ErrorCorrectionLevel {
  if (value === "medium" || value === "high" || value === "maximum") return value;
  throw new CliUsageError("ecc must be medium, high, or maximum");
}

function integer(value: string, name: string, maximum: number): number {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 0 || parsed > maximum) {
    throw new CliUsageError(`${name} must be an integer between 0 and ${maximum}`);
  }
  return parsed;
}

function positiveNumber(value: string, name: string): number {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new CliUsageError(`${name} must be a positive number`);
  }
  return parsed;
}

function parsePage(value: string | undefined): RenderTargetSvgOptions["page"] {
  if (value === undefined) return undefined;
  if (value === "a4") return "a4-portrait";
  throw new CliUsageError("page must be a4");
}

function unsignedBigInt(value: string, name: string): bigint {
  try {
    const parsed = BigInt(value);
    if (parsed < 0n || parsed > 0xffff_ffff_ffff_ffffn) throw new RangeError();
    return parsed;
  } catch {
    throw new CliUsageError(`${name} must be an unsigned 64-bit integer`);
  }
}

export const HELP = `OCTarget experimental v1 encoder

Usage:
  octarget encode --profile id --namespace <0..65535> --identifier <uint64> [options]
  octarget encode --profile compact-url --resolver <name> --identifier <token> [options]

Options:
  --output <path>          Required SVG output path
  --width-mm <number>      Physical width (default: 180)
  --page a4                Center the target on an A4 portrait page (default width: 190)
  --ecc <level>            medium, high, or maximum (default: high)
  --label <text>           Add a human-readable label
  --crop-marks             Add crop marks outside the machine region
  --print-test-marks       Add print diagnostics
  --inverted               Render white on black
  --metadata               Add deterministic SVG metadata
  -h, --help               Show this help
`;
