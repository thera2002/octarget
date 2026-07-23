import type { CompactUrlPayload } from "./types.js";

export type ResolverFunction = (identifier: string) => URL;
export type ResolverRegistry = ReadonlyMap<string, ResolverFunction>;

/**
 * Resolves a compact payload through an application-controlled registry.
 * Returns `undefined` when the resolver is not registered.
 */
export function resolveCompactUrl(
  payload: CompactUrlPayload,
  registry: ResolverRegistry
): URL | undefined {
  return registry.get(payload.resolver)?.(payload.identifier);
}

/** Creates an HTTP(S)-only resolver that URL-encodes every identifier segment. */
export function createPrefixResolver(baseUrl: string | URL): ResolverFunction {
  const base = new URL(baseUrl);
  if (base.protocol !== "https:" && base.protocol !== "http:") {
    throw new TypeError("Resolver base URL must use HTTP or HTTPS");
  }
  return (identifier) => {
    const encodedPath = identifier
      .split("/")
      .map((part) => encodeURIComponent(part))
      .join("/");
    return new URL(encodedPath, base);
  };
}
