# Model training

Model work begins only after canonical generation and decoding are stable enough
to serve as test oracles. Candidate compact keypoint detectors will be selected
by measured accuracy, model size, latency, and backend coverage—not by a fixed
framework preference.

Exports must be validated against the training runtime with numerical tolerances.
Model cards will document architecture, licenses, datasets, intended use,
limitations, and device benchmarks. A neural model may propose detections and
symbol probabilities but cannot bypass deterministic format and CRC validation.
