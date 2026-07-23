# Mobile runtime

The current core and SVG packages are native JavaScript ESM and do not import
Node built-ins, browser globals at module initialization, React, or an inference
runtime. This is the portability boundary for future React Native, Expo,
Android, and iOS bindings.

Camera acquisition and high-rate inference will live in adapters. A pure
JavaScript/WASM route should be attempted first, with future JSI or native
modules hidden behind the same detector interface. Custom native modules would
require an Expo development build/EAS Build and must never be advertised as
working in Expo Go without verification.

No Android or Expo demo is included in this iteration, as requested.
