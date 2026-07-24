import { describe, expect, it, vi } from "vitest";
import { runCli } from "./index.js";

describe("CLI", () => {
  it("encodes an ID target through injected I/O", async () => {
    const writeFile = vi.fn<(path: string, content: string) => Promise<void>>().mockResolvedValue();
    const stdout = vi.fn();
    const stderr = vi.fn();
    const result = await runCli(
      ["encode", "--namespace", "2", "--identifier", "99", "--output", "target.svg"],
      { writeFile, stdout, stderr }
    );
    expect(result).toBe(0);
    expect(writeFile).toHaveBeenCalledOnce();
    expect(writeFile.mock.calls[0]?.[1]).toContain('data-landmark="5"');
    expect(stderr).not.toHaveBeenCalled();
  });

  it("renders a current target onto an A4 portrait page", async () => {
    const writeFile = vi.fn<(path: string, content: string) => Promise<void>>().mockResolvedValue();
    const stdout = vi.fn();
    const stderr = vi.fn();
    const result = await runCli(
      [
        "encode",
        "--namespace",
        "7",
        "--identifier",
        "42",
        "--page",
        "a4",
        "--output",
        "target-a4.svg"
      ],
      { writeFile, stdout, stderr }
    );
    expect(result).toBe(0);
    expect(writeFile.mock.calls[0]?.[1]).toContain('width="210mm" height="297mm"');
    expect(stderr).not.toHaveBeenCalled();
  });

  it("rejects removed v1 options", async () => {
    const result = await runCli(
      ["encode", "--profile", "id", "--namespace", "7", "--identifier", "42", "--output", "x.svg"],
      { writeFile: vi.fn(), stdout: vi.fn(), stderr: vi.fn() }
    );
    expect(result).toBe(1);
  });
});
