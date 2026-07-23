# Threat model

Targets and labels are attacker-controlled input. A successful CRC proves only
accidental-error detection, not authorship. Applications must treat identifiers
and resolved content as untrusted.

The library:

- validates all field lengths and known version/profile values;
- never interprets payloads as HTML or executable code;
- restricts prefix resolvers to HTTP(S);
- XML-escapes human SVG labels;
- embeds no scripts, external resources, raster images, or fonts;
- performs no network requests, telemetry, or frame upload;
- makes URL opening an application-level, user-confirmed action.

Applications should maintain resolver allowlists, constrain output size, rate
limit repeated reads, and avoid unknown deep-link schemes. Resource-exhaustion
tests and fuzzing of malformed codewords remain future hardening work.
