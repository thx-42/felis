import { eq } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { createSignedInApp } from "../api/testing.ts";
import { newId } from "../db/id.ts";
import { member, provider } from "../db/schema.ts";
import { createLimitsReader } from "./limits.ts";

type Server = Awaited<ReturnType<typeof createSignedInApp>>;
let server: Server;

afterEach(() => server.cleanup());

/** A workspace with one account of this preset, and its owner's user id. */
async function setUp(preset: "opencode-go" | "deepseek", cap?: number) {
  server = await createSignedInApp();
  const created = await server.browser.post("/api/workspaces", {
    name: "Maison",
    icon: "M",
    locale: "fr",
    timezone: "Europe/Paris",
  });
  const { id: workspaceId } = (await created.json()) as { id: string };
  server.db
    .insert(provider)
    .values({
      id: newId(),
      workspaceId,
      preset,
      name: preset,
      baseUrl: "https://example.test/v1",
      apiKeyRef: server.vault.set(workspaceId, "key", "sk-very-secret"),
      monthlyTokenCap: cap ?? null,
    })
    .run();
  const owner = server.db
    .select()
    .from(member)
    .where(eq(member.workspaceId, workspaceId))
    .get();
  return owner?.userId ?? "";
}

/** The service's answer, and what was sent to it. */
function service(body: unknown, status = 200) {
  const calls: { url: string; headers: Headers }[] = [];
  const fetcher: typeof fetch = async (input, init) => {
    calls.push({ url: String(input), headers: new Headers(init?.headers) });
    return new Response(JSON.stringify(body), { status });
  };
  return { calls, fetcher };
}

const read = (userId: string, fetcher: typeof fetch) =>
  createLimitsReader({ db: server.db, vault: server.vault, fetch: fetcher })(
    userId,
  );

const meter = (percent: number) => ({
  status: "ok",
  percent,
  resetsAt: "2026-11-21T15:00:00.000Z",
});

test("OpenCode Go's three meters are read with the account's key", async () => {
  const userId = await setUp("opencode-go", 1000);
  const go = service({
    usage: { rolling: meter(30), weekly: meter(100), monthly: meter(12) },
  });
  const [account] = await read(userId, go.fetcher);
  expect(account?.windows.map((w) => [w.period, w.usedPercent])).toEqual([
    ["fiveHours", 30],
    ["week", 100],
    ["month", 12],
    ["cap", 0],
  ]);
  const now = new Date();
  expect(account?.windows.at(-1)?.resetsAt).toBe(
    new Date(now.getFullYear(), now.getMonth() + 1, 1).toISOString(),
  );
  expect(go.calls[0]?.url).toBe("https://opencode.ai/inference/go/v1/usage");
  expect(go.calls[0]?.headers.get("authorization")).toBe(
    "Bearer sk-very-secret",
  );
  expect(JSON.stringify(account)).not.toContain("sk-very-secret");
});

test("a balance is told as money left", async () => {
  const userId = await setUp("deepseek");
  const deepseek = service({
    is_available: true,
    balance_infos: [{ currency: "USD", total_balance: "12.40" }],
  });
  const [account] = await read(userId, deepseek.fetcher);
  expect(account?.balance).toEqual({ amount: 12.4, currency: "USD" });
});

test("a service that refuses says so, without failing the panel", async () => {
  const userId = await setUp("opencode-go");
  const refused = service({ type: "error" }, 403);
  const [account] = await read(userId, refused.fetcher);
  expect(account).toMatchObject({ unavailable: true, windows: [] });
});

test("someone outside the workspace sees no account and asks nothing", async () => {
  await setUp("opencode-go");
  const go = service({});
  expect(await read("somebody-else", go.fetcher)).toEqual([]);
  expect(go.calls).toEqual([]);
});
