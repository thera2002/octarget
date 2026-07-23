# @octarget/vision

Platform-neutral raster warping and manual perspective rectification.

```ts
const result = rectifyPerspective(frame, [topLeft, topRight, bottomRight, bottomLeft]);
```

This phase does not perform automatic target detection. The same rectification
API will later consume semantic landmark geometry produced by a detector.
