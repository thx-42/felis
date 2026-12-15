import { z } from "@felis/shared";
import { AppError } from "../../errors.ts";

/**
 * DigitalOcean's API (github.com/digitalocean/openapi, specification/, read
 * 2026-12-08).
 */
const digitaloceanBaseUrl = "https://api.digitalocean.com/v2";

const errorSchema = z.object({ id: z.string(), message: z.string() });

export type DigitaloceanOptions = {
  /** The account's API token, resolved from the vault for this call only. */
  apiKey: string;
  /** Tests point this at a local fake. */
  baseUrl?: string | undefined;
  /** Between two looks at a running action (a snapshot). */
  pollMs?: number | undefined;
  /** How long one call may take before it counts as unreachable. */
  requestTimeoutMs?: number | undefined;
};

type Request = { method: string; path: string; body?: unknown };

function unreachable(cause: unknown): AppError {
  return new AppError(
    "VM_PROVIDER_FAILED",
    "machines:errors.vmProviderUnreachable",
    { cause },
  );
}

/** A refused call, with DigitalOcean's own message (never the token). */
async function refusal(response: Response): Promise<AppError> {
  if (response.status === 401 || response.status === 403) {
    return new AppError(
      "VM_PROVIDER_REFUSED",
      "machines:errors.vmProviderRefused",
    );
  }
  const parsed = errorSchema.safeParse(await response.json().catch(() => null));
  return new AppError(
    "VM_PROVIDER_FAILED",
    "machines:errors.vmProviderFailed",
    {
      params: {
        status: response.status,
        detail: parsed.success ? parsed.data.message : response.statusText,
      },
    },
  );
}

/** Calls the API; `null` when the resource is missing and `optional` is set. */
export function caller(options: DigitaloceanOptions) {
  const base = options.baseUrl ?? digitaloceanBaseUrl;
  async function call<T>(request: Request, schema: z.ZodType<T>): Promise<T>;
  async function call<T>(
    request: Request & { optional: true },
    schema: z.ZodType<T>,
  ): Promise<T | null>;
  async function call<T>(
    request: Request & { optional?: true },
    schema: z.ZodType<T>,
  ): Promise<T | null> {
    let response: Response;
    try {
      response = await fetch(`${base}${request.path}`, {
        method: request.method,
        headers: {
          authorization: `Bearer ${options.apiKey}`,
          "content-type": "application/json",
          "user-agent": "felis",
        },
        ...(request.body !== undefined && {
          body: JSON.stringify(request.body),
        }),
        // A provider that never answers must not hold the machines after it.
        signal: AbortSignal.timeout(options.requestTimeoutMs ?? 30_000),
      });
    } catch (cause) {
      throw unreachable(cause);
    }
    if (response.status === 404 && request.optional) return null;
    if (!response.ok) throw await refusal(response);
    // A deletion answers 204, without a body.
    const body =
      response.status === 204 ? {} : await response.json().catch(() => null);
    const parsed = schema.safeParse(body);
    if (!parsed.success) throw unreachable(parsed.error);
    return parsed.data;
  }
  return call;
}

export type Call = ReturnType<typeof caller>;
