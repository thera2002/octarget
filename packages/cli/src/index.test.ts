import { describe, expect, it, vi } from "vitest";
import { runCli } from "./index.js";

describe("CLI", () => {
  it("encodes an ID target through injected I/O", async () => {
    const writeFile = vi.fn<(path: string, content: string) => Promise<void>>().mockResolvedValue();
    const stdout = vi.fn();
    const stderr = vi.fn();
    const result = await runCli(
      [
        "encode",
        "--profile",
        "id",
        "--namespace",
        "2",
        "--identifier",
        "99",
        "--output",
        "target.svg"
      ],
      { writeFile, stdout, stderr }
    );
    expect(result).toBe(0);
    expect(writeFile).toHaveBeenCalledOnce();
    expect(writeFile.mock.calls[0]?.[1]).toContain('data-landmark="5"');
    expect(stderr).not.toHaveBeenCalled();
  });
});
