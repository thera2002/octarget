# Expo integration

There is no Expo or Android demo in Phase 1. The portable core is deliberately
free of Node and DOM dependencies so a future package can consume it from an
Expo JavaScript runtime. Camera frame access, WASM support, and inference backend
behavior must be validated on target devices.

If future performance work needs JSI or a native module, documentation will state
that Expo Go is insufficient and provide development-build, prebuild, config
plugin, EAS Build, permission, and debugging instructions. URLs will never open
without explicit user action.
