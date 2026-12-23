import { createHash, timingSafeEqual } from "node:crypto";
import {
  type GatewayConnectionConfig,
  gatewayConnectionConfigSchema,
  safeAttachmentName,
} from "@felis/shared";
import type { Logger } from "pino";
import { AppError } from "../../errors.ts";
import type { GatewayAdapterContext, GatewayFile } from "../types.ts";

/** Splits text into chunks without ever cutting a surrogate pair. */
export function chunkText(text: string, max: number): string[] {
  if (text.length === 0) return [];
  const limit = Math.max(1, Math.floor(max));
  const chunks: string[] = [];
  let current = "";
  for (const character of text) {
    if (current.length > 0 && current.length + character.length > limit) {
      chunks.push(current);
      current = "";
    }
    current += character;
    if (current.length >= limit) {
      chunks.push(current);
      current = "";
    }
  }
  if (current.length > 0) chunks.push(current);
  return chunks;
}

/** Compares secrets without leaking their length through timing. */
export function safeEqual(left: string, right: string): boolean {
  if (left.length === 0 || right.length === 0) return false;
  const leftHash = createHash("sha256").update(left).digest();
  const rightHash = createHash("sha256").update(right).digest();
  return timingSafeEqual(leftHash, rightHash);
}

/** Remembers recent external event ids; false when the key was already seen. */
export function rememberEvent(seen: Set<string>, key: string): boolean {
  if (seen.has(key)) return false;
  seen.add(key);
  if (seen.size > 500) {
    const oldest = seen.values().next().value;
    if (oldest !== undefined) seen.delete(oldest);
  }
  return true;
}

/** Rejects operations before the adapter has a live port. */
export function requirePort<T>(port: T | undefined): T {
  if (!port) {
    throw new AppError("GATEWAY_NOT_STARTED", "common:errors.internal");
  }
  return port;
}

export type ApprovalButton = { toolCallId: string; allow: boolean };

/** Reads a `gw:allow:<id>` or `gw:deny:<id>` button payload. */
export function parseApprovalButton(data: string): ApprovalButton | undefined {
  const match = /^gw:(allow|deny):(.+)$/.exec(data);
  const action = match?.[1];
  const toolCallId = match?.[2];
  if (!action || !toolCallId) return undefined;
  return { allow: action === "allow", toolCallId };
}

/** Reads a secret that may be absent, but never hides a vault failure. */
export function readOptionalSecret(
  context: GatewayAdapterContext,
  key: string,
): string | undefined {
  try {
    return context.resolveSecret(key);
  } catch (error) {
    if (error instanceof AppError && error.code === "SECRET_NOT_FOUND") {
      return undefined;
    }
    throw error;
  }
}

export function logFailure(
  logger: Logger,
  message: string,
  error: unknown,
  fields: Record<string, unknown> = {},
): void {
  logger.error({ ...fields, err: error }, message);
}

export function catchAndLog(
  promise: Promise<unknown>,
  logger: Logger,
  message: string,
  fields: Record<string, unknown> = {},
): void {
  void promise.catch((error) => {
    logFailure(logger, message, error, fields);
  });
}

/** Rejects a connection whose stored settings no longer fit the schema. */
export function connectionConfig(
  context: GatewayAdapterContext,
): GatewayConnectionConfig {
  const parsed = gatewayConnectionConfigSchema.safeParse(
    context.connection.configJson,
  );
  if (!parsed.success) {
    throw new AppError("INVALID_GATEWAY_CONFIG", "common:errors.internal", {
      cause: parsed.error,
    });
  }
  return parsed.data;
}

export function requiredString(
  value: string | undefined,
  name: string,
): string {
  if (value === undefined || value.length === 0) {
    throw new AppError("INVALID_GATEWAY_CONFIG", "common:errors.internal", {
      cause: new Error(`${name} is required`),
    });
  }
  return value;
}

/** Normalizes a file before it leaves through a network adapter. */
export function normalizeGatewayFile(file: GatewayFile): GatewayFile {
  const mimeType = file.mimeType.trim() || "application/octet-stream";
  return { name: safeAttachmentName(file.name), mimeType, bytes: file.bytes };
}

/** An empty thread id means "no thread" everywhere in the Gateway. */
export function threadIdOf(value: string | undefined): string | undefined {
  return value === undefined || value.length === 0 ? undefined : value;
}

/** Parses a webhook body; malformed JSON is a typed request error. */
export function parseJsonBody(body: string): unknown {
  try {
    return JSON.parse(body) as unknown;
  } catch (error) {
    throw new AppError("INVALID_REQUEST", "common:errors.internal", {
      cause: error,
    });
  }
}

/** Webhook timestamps in Unix seconds become the Gateway's milliseconds. */
export function unixSecondsToMs(
  value: string | number | undefined,
): number | undefined {
  if (value === undefined) return undefined;
  const seconds = typeof value === "number" ? value : Number(value);
  return Number.isFinite(seconds) ? seconds * 1000 : undefined;
}
