import { z } from "@felis/shared";
import { ApiError, api } from "../lib/api.ts";

const bridgeTokenSchema = z.object({
  token: z.string().min(1).max(512),
});

/** A call from an artifact's page, as its bridge posts it (D-120, D-122). */
export const bridgeCallSchema = bridgeTokenSchema.extend({
  felis: z.literal("call"),
  id: z.number(),
  method: z.enum([
    "storage.get",
    "storage.set",
    "storage.delete",
    "storage.list",
    "ask",
    "api",
  ]),
  args: z.object({
    scope: z.enum(["me", "shared"]).default("me"),
    key: z.string().max(200).optional(),
    value: z.json().optional(),
    prefix: z.string().max(200).optional(),
    prompt: z.string().max(20_000).optional(),
  }),
});
export type BridgeCall = z.infer<typeof bridgeCallSchema>;

/** What went wrong in a page, as its bridge tells it (D-125). */
export const pageProblemSchema = bridgeTokenSchema.extend({
  felis: z.literal("problem"),
  kind: z.enum(["error", "load", "policy"]),
  detail: z.string().max(500),
});
export type PageProblem = z.infer<typeof pageProblemSchema>;

export type BridgeInbound =
  | { kind: "problem"; problem: PageProblem }
  | { kind: "call"; call: BridgeCall };

/** A message of the frame's bridge, only with this page's capability. */
export function bridgeInbound(
  data: unknown,
  expectedToken: string | undefined,
): BridgeInbound | undefined {
  if (expectedToken === undefined) return undefined;
  const token = bridgeTokenSchema.safeParse(data);
  if (!token.success || token.data.token !== expectedToken) return undefined;
  const problem = pageProblemSchema.safeParse(data);
  if (problem.success) return { kind: "problem", problem: problem.data };
  const call = bridgeCallSchema.safeParse(data);
  return call.success ? { kind: "call", call: call.data } : undefined;
}

/** The capability of an artifact page, carried in its file address. */
export function bridgeCapabilityOf(src: string): string | undefined {
  try {
    const url = new URL(src, "http://felis.local");
    const match = /^\/artifact-files\/([^/]+)\//.exec(url.pathname);
    if (match?.[1] === undefined) return undefined;
    return decodeURIComponent(match[1]);
  } catch {
    return undefined;
  }
}

const prefixOf = (slug: string) => `felis.artifact.${slug}.`;

/**
 * A visitor's own data stays in this browser, under the artifact's prefix:
 * the page itself, in an opaque origin, has no storage of its own.
 */
export function localStorageCall(
  storage: Storage,
  slug: string,
  call: BridgeCall,
): unknown {
  const base = prefixOf(slug);
  const { key = "", value, prefix = "" } = call.args;
  if (call.method === "storage.list") {
    return Array.from({ length: storage.length }, (_, index) =>
      storage.key(index),
    )
      .filter((name): name is string => name !== null)
      .filter((name) => name.startsWith(base + prefix))
      .map((name) => name.slice(base.length))
      .sort();
  }
  if (call.method === "storage.set") {
    storage.setItem(base + key, JSON.stringify(value ?? null));
    return null;
  }
  if (call.method === "storage.delete") {
    storage.removeItem(base + key);
    return null;
  }
  const found = storage.getItem(base + key);
  return found === null ? null : (JSON.parse(found) as unknown);
}

/** The app's own server said no, in words meant for its page. */
class ServerRefusal extends Error {}

/** Runs a page's call: on the server, or here for a visitor's own data. */
export async function answerCall(
  slug: string,
  signedIn: boolean,
  call: BridgeCall,
  /** From a thumbnail: what it changes is not kept. */
  dry = false,
): Promise<unknown> {
  if (call.method === "api") {
    const answer = await api(
      `/api/public/artifacts/${encodeURIComponent(slug)}/call`,
      z.object({ value: z.unknown(), error: z.string().optional() }),
      { body: { name: call.args.key, input: call.args.value ?? null, dry } },
    );
    if (answer.error !== undefined) throw new ServerRefusal(answer.error);
    return answer.value;
  }
  if (call.method === "ask") {
    const { text } = await api(
      `/api/public/artifacts/${encodeURIComponent(slug)}/ask`,
      z.object({ text: z.string() }),
      { body: { prompt: call.args.prompt ?? "" } },
    );
    return text;
  }
  if (call.args.scope === "me" && !signedIn) {
    return localStorageCall(window.localStorage, slug, call);
  }
  const { value } = await api(
    `/api/public/artifacts/${encodeURIComponent(slug)}/storage`,
    z.object({ value: z.unknown() }),
    { body: { ...call.args, method: call.method } },
  );
  return value;
}

/** What the page's promise is rejected with. */
export function failureOf(error: unknown): string {
  return error instanceof ApiError || error instanceof ServerRefusal
    ? error.message
    : String(error);
}
