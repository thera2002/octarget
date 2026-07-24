import { defineConfig } from "vite";

export default defineConfig({
  root: new URL(".", import.meta.url).pathname,
  resolve: {
    alias: {
      "@octarget/core": new URL("../../packages/core/src/index.ts", import.meta.url).pathname,
      "@octarget/decoder": new URL("../../packages/decoder/src/index.ts", import.meta.url).pathname,
      "@octarget/detector": new URL("../../packages/detector/src/index.ts", import.meta.url)
        .pathname,
      "@octarget/geometry": new URL("../../packages/geometry/src/index.ts", import.meta.url)
        .pathname,
      "@octarget/tracking": new URL("../../packages/tracking/src/index.ts", import.meta.url)
        .pathname,
      "@octarget/vision": new URL("../../packages/vision/src/index.ts", import.meta.url).pathname
    }
  }
});
