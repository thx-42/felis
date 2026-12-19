import type { GatewayFile } from "../types.ts";

export type OutboundFileKind = "image" | "document";

export function outboundFileKind(
  file: Pick<GatewayFile, "mimeType">,
): OutboundFileKind {
  return file.mimeType.toLowerCase().startsWith("image/")
    ? "image"
    : "document";
}
