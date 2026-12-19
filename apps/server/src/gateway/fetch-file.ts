import { basename } from "node:path";
import { uploadMaxBytes } from "@felis/shared";
import { type Dispatcher, fetch, type Response } from "undici";
import { AppError } from "../errors.ts";
import { publicDispatcher } from "../web/public-dispatcher.ts";

const maxRedirects = 5;
const timeoutMs = 30_000;
const redirectStatuses = new Set([301, 302, 303, 307, 308]);

function checkedUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch (cause) {
    throw new AppError("GATEWAY_FILE_URL", "gateway:files.unavailable", {
      cause,
    });
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new AppError("GATEWAY_FILE_URL", "gateway:files.unavailable");
  }
  if (url.username !== "" || url.password !== "") {
    throw new AppError("GATEWAY_FILE_URL", "gateway:files.unavailable");
  }
  url.hash = "";
  return url;
}

async function fetchWithRedirects(
  start: URL,
  dispatcher: Dispatcher,
): Promise<{ response: Response; url: URL }> {
  let current = start;
  for (let hop = 0; hop <= maxRedirects; hop++) {
    const response = await fetch(current, {
      dispatcher,
      redirect: "manual",
      headers: { "user-agent": "felis" },
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (!redirectStatuses.has(response.status)) {
      return { response, url: current };
    }
    const location = response.headers.get("location");
    await response.body?.cancel().catch(() => undefined);
    if (!location) break;
    current = checkedUrl(new URL(location, current).toString());
  }
  throw new AppError("GATEWAY_FILE_URL", "gateway:files.unavailable");
}

async function readBytes(response: Response): Promise<Buffer> {
  const length = Number(response.headers.get("content-length") ?? "0");
  if (Number.isFinite(length) && length > uploadMaxBytes) {
    await response.body?.cancel().catch(() => undefined);
    throw new AppError("GATEWAY_FILE_TOO_LARGE", "gateway:files.tooLarge");
  }
  if (!response.body) return Buffer.alloc(0);
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > uploadMaxBytes) {
        await reader.cancel().catch(() => undefined);
        throw new AppError("GATEWAY_FILE_TOO_LARGE", "gateway:files.tooLarge");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return Buffer.concat(chunks, total);
}

/** Downloads a public HTTP(S) file or image with SSRF and size guards. */
export async function fetchGatewayFile(
  rawUrl: string,
  dispatcher: Dispatcher = publicDispatcher,
): Promise<{ bytes: Buffer; name: string; contentType: string }> {
  const { response, url } = await fetchWithRedirects(
    checkedUrl(rawUrl),
    dispatcher,
  );
  if (!response.ok) {
    await response.body?.cancel().catch(() => undefined);
    throw new AppError("GATEWAY_FILE_URL", "gateway:files.unavailable");
  }
  const bytes = await readBytes(response);
  const rawName = decodeURIComponent(basename(url.pathname) || "");
  const name = rawName && rawName !== "/" ? rawName : "file";
  const contentType = (response.headers.get("content-type") ?? "")
    .split(";")[0]
    ?.trim()
    .toLowerCase();
  return { bytes, name, contentType: contentType ?? "" };
}
