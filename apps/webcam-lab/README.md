# OCTarget webcam laboratory

Run from the repository root:

```bash
pnpm --filter @octarget/webcam-lab dev
```

Open the displayed localhost URL and allow camera access. The laboratory scans
the live preview for the complete six-landmark constellation and overlays its
current candidate. When a candidate is found, move closer while keeping all
landmarks visible, then freeze a frame and choose **Detect and decode frame**.

Manual landmark selection remains available for inspection and difficult test
images. Select the centers in this order:

1. landmark 0 — circle;
2. landmark 1 — capsule;
3. landmark 2 — rounded triangle;
4. landmark 3 — diamond;
5. landmark 4 — hexagon;
6. landmark 5 — teardrop.

The application rectifies and decodes locally. The detector is a deterministic
baseline, not a safety-critical navigation system; tracking and multi-frame
fusion are not implemented yet. No frames are uploaded, and PNG/JSON downloads
require explicit action.
