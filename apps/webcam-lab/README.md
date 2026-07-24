# OCTarget webcam laboratory

Run from the repository root:

```bash
npm run webcam-lab
```

If pnpm is installed, `pnpm --filter @octarget/webcam-lab dev` is equivalent.

Open the displayed localhost URL and allow camera access. The laboratory scans
the live preview for the complete six-bullseye constellation and overlays its
current candidate. When a candidate is found, move closer while keeping all
landmarks visible, then freeze a frame and choose **Detect and decode frame**.

Manual landmark selection remains available for inspection and difficult test
images. Select the centers in this order:

1. landmark 0 — upper-left bullseye;
2. landmark 1 — upper-right bullseye;
3. landmark 2 — right bullseye;
4. landmark 3 — lower-right bullseye;
5. landmark 4 — lower-left bullseye;
6. landmark 5 — left bullseye.

Use **Scan OCTarget** for a complete local camera session. It starts the camera
when needed, detects the constellation, asks the user to approach when the
payload is undersampled, then announces a CRC-validated identity immediately
from one high-quality frame or fuses up to three usable frames otherwise. The
detector is a deterministic baseline, not a
safety-critical navigation system. No frames are uploaded, and PNG/JSON
downloads require explicit action.
