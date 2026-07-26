# `@octarget/detector`

Platform-neutral classical candidate detector for the OCTarget landmark
constellation. It performs multi-scale local grayscale conversion, adaptive
local binarization, connected-component analysis, contrast-based radial
bullseye scoring, and geometric constellation verification. A geometrically
plausible candidate then has to pass independent anchor-signature checks. When
it is large enough, the detector also measures the expected payload lattice as a diagnostic, but this never vetoes
constellation acquisition. It returns ordered anchor observations only;
rectification, sampling, and payload decoding remain separate responsibilities.

This is an explainable baseline and test oracle. It is not a substitute for the
future learned detector on difficult backgrounds, extreme blur, or occlusion.
