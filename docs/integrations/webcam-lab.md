# Webcam laboratory

Start the separate local application:

```bash
pnpm --filter @octarget/webcam-lab dev
```

Open the localhost URL printed by Vite. `localhost` is a secure browser context
for `getUserMedia`; approve access and select **AUKEY PC-LM1 USB Camera** from the
camera list.

Alternatively, use **Load a photo** to process an image taken with a phone. The
same detection, rectification, decoding, and reporting path is used. Large
photos are downscaled to at most 4096 pixels on their longest side to bound
browser memory while retaining substantially more target detail than the USB
webcam. EXIF orientation is applied by the browser image decoder.

For distance and camera comparisons, select multiple photos with **Load
photo(s)** and then choose **Detect and decode frame**. The laboratory processes
the files sequentially through automatic detection, adaptive rectification,
and decoding. The batch statistics box records each file's name, media type,
byte size, original and processed dimensions, detection evidence, estimated
target footprint, rectification size, stage timings, decode/ECC result, and
sampling diagnostics; it also provides aggregate totals and can be downloaded
as JSON. Browsers deliberately do not expose an uploaded file's local path, so
the report records the file name and explicitly marks its path unavailable.
For a successful detection, `analysisScope` records whether it was verified on
the full frame or after coarse-to-fine candidate-region refinement.

## Guided session

1. Print one of the SVG examples without scaling or clipping.
2. Choose **Scan OCTarget**. It starts the camera when needed and searches for
   the complete six-bullseye constellation.
3. When the app says that the target was found, approach while keeping all six
   landmarks visible. The scan session needs a projected target width of at
   least 110 px before it admits v3 payload evidence.
4. A sharp, high-confidence frame with sufficient payload contrast is accepted
   immediately after ECC and CRC validation. Otherwise hold the frame steady
   while the app fuses up to three usable frames before announcing identity.
5. Freeze a reasonably sharp frame and choose **Detect and decode frame** when
   you need a diagnostic still-image report instead.
6. If automatic detection fails, select all six bullseye centers in canonical
   order: upper-left, upper-right, right, lower-right, lower-left, and left.
   Six observations make the manual homography overdetermined and less
   sensitive to one imperfect click.
7. Run **Rectify and decode** after manual selection.
8. Download the PNG and JSON report only when the frame is suitable for the
   local research dataset.

The decoder applies a small bounded residual alignment based on the cell
outlines and reports that offset and its outline contrast. This corrects minor
manual localization error, but cannot recover cells that are optically blurred.
Keep the measured target width above the app's 180 px recommendation whenever
possible. The report includes frame dimensions, automatic or manual observations,
landmark-polygon area, processing time, payload result, ECC/erasure diagnostics,
and sampling confidence. The classical detector is an experimental baseline;
it requires all six landmarks. The scan session can accept one high-quality
payload observation or fuse up to three observations. During a live scan, a
separate guidance track reports the target's camera-relative horizontal position
every detection cycle while payload identification runs at a lower cadence. A
materially displaced detection starts a new evidence session, preventing samples
from different targets being fused.

A valid constellation with an undecodable reference is reported as `approach`,
not as an unidentified success or a generic failure. Applications may announce
“target acquired, move closer” in this state. Only ECC- and CRC-validated
content produces `identified`.

All processing is local. The application does not upload frames, automatically
open decoded URLs, or start the camera before explicit user action. Camera
selection uses browser device identifiers rather than Linux `/dev/video*`
paths, so the host browser can select `/dev/video2` even when the Codex sandbox
cannot access that device.

Downloaded camera frames and reports are deliberately ignored by Git because
they may contain identifiable people or private surroundings.
