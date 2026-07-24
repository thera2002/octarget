# Browser integration

`@octarget/core` can encode and decode canonical symbols in browsers.
`@octarget/svg` returns a string, `Blob`, or percent-encoded data URL. The
`apps/web-octarget-gen` Vite app demonstrates local generation, preview, download,
and clipboard copying using semantic HTML and keyboard-accessible controls.

`@octarget/decoder` accepts packed `ImageData`-compatible RGBA bytes after the
application has rectified a target into canonical coordinates. It contains no
canvas dependency and can therefore run in a window, worker, or compatible
JavaScript mobile runtime.

No camera frames leave the device. Camera acquisition and detection are outside
Phase 1 and will require explicit permission and a worker-friendly buffer API.
