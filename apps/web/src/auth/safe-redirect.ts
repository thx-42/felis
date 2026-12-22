const base = "http://felis.local";

function hasControlOrBackslash(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f || code === 0x5c) return true;
  }
  return false;
}

/** A path to return to after sign-in, or home: never another origin or scheme. */
export function safeRedirect(value: unknown): string {
  if (typeof value !== "string") return "/";
  if (!value.startsWith("/")) return "/";
  if (hasControlOrBackslash(value) || value.startsWith("//")) return "/";
  try {
    const url = new URL(value, base);
    // Dot segments collapse here: "/..//host" comes out protocol-relative.
    if (url.origin !== base || url.pathname.startsWith("//")) return "/";
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return "/";
  }
}
