import { type Dispatcher, fetch, type Response } from "undici";
import { AppError } from "../errors.ts";
import { htmlToMarkdown } from "./page-markdown.ts";
import { publicDispatcher } from "./public-dispatcher.ts";

export type FetchedPage = {
  url: string;
  title: string | undefined;
  contentType: string;
  markdown: string;
  truncated: boolean;
};

export type FetchPageOptions = {
  dispatcher?: Dispatcher;
  signal?: AbortSignal;
  maxChars?: number;
};

const defaultMaxChars = 60_000;
const maxBodyBytes = 5 * 1024 * 1024;
const maxRedirects = 10;
const timeoutMs = 30_000;
const redirectStatuses = new Set([301, 302, 303, 307, 308]);

const requestHeaders = {
  "user-agent": "felis",
  accept: "text/markdown, text/html;q=0.9, text/plain;q=0.8, */*;q=0.1",
};

type PageResponse = { response: Response; url: URL };

function failed(url: string, cause: unknown): AppError {
  return new AppError("WEB_FETCH_FAILED", "runs:web.failed", {
    params: { url },
    cause,
  });
}

function checkedUrl(url: URL): URL {
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new AppError("WEB_FETCH_SCHEME", "runs:web.scheme");
  }
  if (url.username !== "" || url.password !== "") {
    throw new AppError("WEB_FETCH_CREDENTIALS", "runs:web.credentials");
  }
  url.hash = "";
  return url;
}

function parseTargetUrl(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch (cause) {
    throw failed(raw, cause);
  }
  return checkedUrl(url);
}

function knownAppError(error: unknown): AppError | undefined {
  let current: unknown = error;
  for (
    let depth = 0;
    depth < 5 && typeof current === "object" && current !== null;
    depth += 1
  ) {
    if (current instanceof AppError) return current;
    if (!("cause" in current)) return undefined;
    current = current.cause;
  }
  return undefined;
}

async function requestPage(
  start: URL,
  dispatcher: Dispatcher,
  signal: AbortSignal,
): Promise<PageResponse> {
  let current = start;
  for (let redirects = 0; ; redirects += 1) {
    const response = await fetch(current, {
      redirect: "manual",
      headers: requestHeaders,
      dispatcher,
      signal,
    });
    if (!redirectStatuses.has(response.status)) {
      return { response, url: current };
    }
    const location = response.headers.get("location");
    if (location === null) return { response, url: current };
    await response.body?.cancel().catch(() => undefined);
    if (redirects >= maxRedirects) {
      throw new Error("Too many redirects");
    }
    let next: URL;
    try {
      next = new URL(location, current);
    } catch (cause) {
      throw new Error("Invalid redirect location", { cause });
    }
    current = checkedUrl(next);
  }
}

/** The charset the header names, else a `<meta>` near the top, else UTF-8. */
function decode(bytes: Buffer, header: string | null): string {
  const declared =
    header?.match(/charset=["']?([\w-]+)/i)?.[1] ??
    bytes
      .subarray(0, 1024)
      .toString("latin1")
      .match(/<meta[^>]+charset=["']?([\w-]+)/i)?.[1];
  try {
    return new TextDecoder(declared ?? "utf-8").decode(bytes);
  } catch {
    // An unknown label: most pages that misname it are UTF-8.
    return new TextDecoder().decode(bytes);
  }
}

async function readBody(response: Response): Promise<string> {
  if (response.body === null) return "";
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBodyBytes) {
        await reader.cancel().catch(() => undefined);
        throw new AppError("WEB_FETCH_TOO_LARGE", "runs:web.tooLarge");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  return decode(
    Buffer.concat(chunks, total),
    response.headers.get("content-type"),
  );
}

function mediaTypeOf(header: string | null): string {
  const type = (header ?? "").split(";")[0]?.trim().toLowerCase();
  return type === undefined || type === "" ? "unknown" : type;
}

const isJsonType = (type: string) =>
  type === "application/json" || type.endsWith("+json");

function isTextType(type: string): boolean {
  return (
    type.startsWith("text/") || isJsonType(type) || type === "application/xml"
  );
}

/** JSON without its indentation: the model reads fewer tokens for the same data. */
function compactJson(body: string): string {
  try {
    return JSON.stringify(JSON.parse(body));
  } catch {
    // Not valid JSON despite its type: the model gets it as sent.
    return body;
  }
}

function isSupportedType(type: string): boolean {
  return (
    type === "text/html" || type === "application/xhtml+xml" || isTextType(type)
  );
}

function isSuccess(status: number): boolean {
  return status >= 200 && status < 300;
}

function unsupportedType(type: string): AppError {
  return new AppError("WEB_FETCH_TYPE", "runs:web.unsupportedType", {
    params: { type },
  });
}

function render(
  body: string,
  contentType: string,
  url: string,
): { title: string | undefined; markdown: string } {
  if (contentType === "text/html" || contentType === "application/xhtml+xml") {
    return htmlToMarkdown(body, url);
  }
  if (isJsonType(contentType)) {
    return { title: undefined, markdown: compactJson(body) };
  }
  if (isTextType(contentType)) return { title: undefined, markdown: body };
  throw unsupportedType(contentType);
}

export async function fetchPage(
  rawUrl: string,
  options: FetchPageOptions = {},
): Promise<FetchedPage> {
  const target = parseTargetUrl(rawUrl);
  const dispatcher = options.dispatcher ?? publicDispatcher;
  const signal =
    options.signal === undefined
      ? AbortSignal.timeout(timeoutMs)
      : AbortSignal.any([options.signal, AbortSignal.timeout(timeoutMs)]);
  let response: Response;
  let finalUrl: URL;
  let contentType: string;
  let body: string;
  try {
    const result = await requestPage(target, dispatcher, signal);
    response = result.response;
    finalUrl = result.url;
    if (!isSuccess(response.status)) {
      await response.body?.cancel().catch(() => undefined);
      throw new AppError("WEB_FETCH_STATUS", "runs:web.status", {
        params: { status: response.status, url: finalUrl.href },
      });
    }
    contentType = mediaTypeOf(response.headers.get("content-type"));
    if (!isSupportedType(contentType)) {
      await response.body?.cancel().catch(() => undefined);
      throw unsupportedType(contentType);
    }
    const declared = Number(response.headers.get("content-length"));
    if (Number.isFinite(declared) && declared > maxBodyBytes) {
      await response.body?.cancel().catch(() => undefined);
      throw new AppError("WEB_FETCH_TOO_LARGE", "runs:web.tooLarge");
    }
    body = await readBody(response);
  } catch (error) {
    const known = knownAppError(error);
    if (known !== undefined) throw known;
    throw failed(target.href, error);
  }
  const rendered = render(body, contentType, finalUrl.href);
  const maxChars = options.maxChars ?? defaultMaxChars;
  const truncated = rendered.markdown.length > maxChars;
  return {
    url: finalUrl.href,
    title: rendered.title,
    contentType,
    markdown: truncated
      ? rendered.markdown.slice(0, maxChars)
      : rendered.markdown,
    truncated,
  };
}
