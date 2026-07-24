import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@octarget/core": new URL("./packages/core/src/index.ts", import.meta.url).pathname,
      "@octarget/decoder/testing": new URL(
        "./packages/decoder/src/testing/index.ts",
        import.meta.url
      ).pathname,
      "@octarget/decoder": new URL("./packages/decoder/src/index.ts", import.meta.url).pathname,
      "@octarget/detector/testing": new URL(
        "./packages/detector/src/testing/index.ts",
        import.meta.url
      ).pathname,
      "@octarget/detector": new URL("./packages/detector/src/index.ts", import.meta.url).pathname,
      "@octarget/geometry": new URL("./packages/geometry/src/index.ts", import.meta.url).pathname,
      "@octarget/svg": new URL("./packages/svg/src/index.ts", import.meta.url).pathname,
      "@octarget/tracking": new URL("./packages/tracking/src/index.ts", import.meta.url).pathname,
      "@octarget/vision": new URL("./packages/vision/src/index.ts", import.meta.url).pathname,
      "@octarget/cli": new URL("./packages/cli/src/index.ts", import.meta.url).pathname
    }
  },
  test: {
    include: ["packages/**/*.test.ts"],
    coverage: { provider: "v8", reporter: ["text", "html"] }
  }
});
