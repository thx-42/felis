import { z } from "@felis/shared";
import { AppError } from "../../errors.ts";

/** Hetzner Cloud's API (docs.hetzner.cloud, OpenAPI cloud.spec.json, read 2026-12-08). */
export const hetznerBaseUrl = "https://api.hetzner.cloud/v1";

const errorSchema = z.object({
  error: z.object({ code: z.string(), message: z.string() }),
});

export type HetznerOptions = {
  /** The account's API token, resolved from the vault for this call only. */
  apiKey: string;
  /** Tests point this at a local fake. */
  baseUrl?: string | undefined;
  /** Between two looks at a running action (an image being made). */
  pollMs?: number | undefined;
  /** How long a snapshot may take before felis gives up on it. */
  snapshotTimeoutMs?: number | undefined;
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

/** A refused call, with Hetzner's own message (never the token). */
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
        detail: parsed.success
          ? parsed.data.error.message
          : response.statusText,
      },
    },
  );
}

/** Calls the API; every answer is read by the given schema. */
export function caller(options: HetznerOptions) {
  const base = options.baseUrl ?? hetznerBaseUrl;
  return async <T>(request: Request, schema: z.ZodType<T>): Promise<T> => {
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
    if (!response.ok) throw await refusal(response);
    // A deletion of an image answers 204, without a body.
    const body =
      response.status === 204 ? {} : await response.json().catch(() => null);
    const parsed = schema.safeParse(body);
    if (!parsed.success) throw unreachable(parsed.error);
    return parsed.data;
  };
}

export type Call = ReturnType<typeof caller>;
