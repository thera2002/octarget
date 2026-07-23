# `@octarget/detector`

Platform-neutral classical candidate detector for the OCTarget landmark
constellation. It performs local grayscale conversion, Otsu thresholding,
connected-component analysis, coarse shape scoring, and geometric constellation
verification. It returns semantic landmark observations only; rectification,
sampling, and payload decoding remain separate responsibilities.

This is an explainable baseline and test oracle. It is not a substitute for the
future learned detector on difficult backgrounds, extreme blur, or occlusion.
