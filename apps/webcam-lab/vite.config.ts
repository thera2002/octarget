import { defineConfig } from "vite";

export default defineConfig({
  resolve: {
    alias: {
      "@octarget/core": new URL("../../packages/core/src/index.ts", import.meta.url).pathname,
      "@octarget/decoder": new URL("../../packages/decoder/src/index.ts", import.meta.url).pathname,
      "@octarget/detector": new URL("../../packages/detector/src/index.ts", import.meta.url)
        .pathname,
      "@octarget/geometry": new URL("../../packages/geometry/src/index.ts", import.meta.url)
        .pathname,
      "@octarget/vision": new URL("../../packages/vision/src/index.ts", import.meta.url).pathname
    }
  }
});
