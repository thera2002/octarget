# USB webcam validation plan

The connected USB webcam will be used after geometric rectification is
available. Camera ownership does not belong in `@octarget/decoder`; a separate
Node.js capture tool will provide frames to the same platform-neutral image
interfaces used by browser and future mobile adapters.

Initial manual sessions should record, with explicit operator consent:

- camera device and negotiated resolution;
- printed target physical width and paper/ink settings;
- distance, roll, and approximate view angle;
- illumination and glare conditions;
- raw frame or lossless crop;
- detected polygon, homography, and rectified grayscale image;
- decoded payload and cell-confidence diagnostics.

Frames remain local by default. The capture tool must list devices before
opening one, never upload frames, and write only to an explicitly selected
dataset directory. Webcam tests complement deterministic fixtures; they do not
replace reproducible regression tests.
