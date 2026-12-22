import { eq } from "drizzle-orm";
import { afterEach, expect, test, vi } from "vitest";
import { z } from "zod";
import { createSignedInApp } from "../api/testing.ts";
import { member, provider } from "../db/schema.ts";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { askWithoutTools, type ToollessDeps } from "./toolless.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
afterEach(() => server.cleanup());

test("a reading's time does not run while it waits for a subscription", async () => {
  server = await createSignedInApp();
  const { ws, agentId } = await workspaceWithMoka(server);
  server.db.update(provider).set({ preset: "chatgpt" }).run();
  const agentMember = server.db
    .select({ id: member.id })
    .from(member)
    .where(eq(member.agentId, agentId))
    .get();
  let clocks = 0;
  const holding: (() => void)[] = [];
  const codex = {
    acquire: () =>
      new Promise((_, reject) => {
        holding.push(() => reject(new Error("freed")));
      }),
  } as unknown as NonNullable<ToollessDeps["codex"]>;
  const deps = {
    db: server.db,
    vault: server.vault,
    codex,
  } as unknown as ToollessDeps;
  const asks = Array.from({ length: 4 }, () =>
    askWithoutTools(deps, {
      workspaceId: ws,
      agentMemberId: agentMember?.id ?? "",
      instructions: "",
      message: "",
      schema: z.object({}),
      locale: "fr",
      quick: true,
      signal: () => {
        clocks += 1;
        return new AbortController().signal;
      },
    }).catch(() => "freed"),
  );
  await vi.waitFor(() => expect(holding).toHaveLength(3));
  expect(clocks).toBe(3);
  holding[0]?.();
  await vi.waitFor(() => expect(holding).toHaveLength(4));
  expect(clocks).toBe(4);
  for (const free of holding) free();
  await Promise.all(asks);
});
