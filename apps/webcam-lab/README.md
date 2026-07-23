# OCTarget webcam laboratory

Run from the repository root:

```bash
pnpm --filter @octarget/webcam-lab dev
```

Open the displayed localhost URL, allow camera access, select the AUKEY camera,
freeze a frame, and click the centers of these printed landmarks in this order:

1. landmark 0 — circle;
2. landmark 1 — capsule;
3. landmark 3 — diamond;
4. landmark 4 — crescent.

The application rectifies and decodes locally. It performs no automatic target
detection and uploads no frames. PNG and JSON downloads require explicit action.
