import { dmResponseSchema } from "@felis/shared";
import { and, eq } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { createSignedInApp } from "../api/testing.ts";
import { readCard } from "../chat/card.ts";
import { message, thread } from "../db/schema.ts";
import { offerActiveMode } from "./idle-offer.ts";
import { activeAgents, agentThreads } from "./idle-review-queries.ts";
import { workspaceWithMoka } from "./testing.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
afterEach(() => server.cleanup());

const hour = 60 * 60_000;

test("offers the active mode until a human says never, 'No' only skips a day", async () => {
  server = await createSignedInApp();
  const { ws, agentId } = await workspaceWithMoka(server);
  const dm = dmResponseSchema.parse(
    await (await server.browser.post(`/api/agents/${agentId}/dm`, {})).json(),
  );
  server.db
    .update(thread)
    .set({
      digest: {
        summary: "Release notes ready.",
        done: ["Release notes"],
        open: ["Run the smoke test"],
        canContinueAlone: true,
      },
    })
    .where(eq(thread.id, dm.threadId))
    .run();
  const entry = activeAgents(server.db).find((a) => a.agentId === agentId);
  if (!entry) throw new Error("no agent");
  const offer = (at: number) =>
    offerActiveMode(
      server.db,
      entry,
      agentThreads(server.db, ws, [entry.memberId]),
      new Date(at),
    );
  const lastOffer = () =>
    server.db
      .select()
      .from(message)
      .where(
        and(
          eq(message.threadId, dm.threadId),
          eq(message.authorMemberId, entry.memberId),
        ),
      )
      .all()
      .filter((row) => readCard(row.card)?.kind === "idle_review")
      .at(-1);
  const decline = (forever: boolean) =>
    server.browser.post(`/api/agents/${agentId}/idle-review/decline`, {
      messageId: lastOffer()?.id,
      forever,
    });

  const t0 = Date.now();
  expect(offer(t0)).toBe(dm.threadId);
  expect(lastOffer()?.bodyMd).toContain("Run the smoke test");
  expect(offer(t0 + hour)).toBeUndefined();

  expect((await decline(false)).status).toBe(204);
  expect(readCard(lastOffer()?.card)).toMatchObject({ declined: "once" });
  expect(offer(t0 + 25 * hour)).toBe(dm.threadId);

  expect((await decline(true)).status).toBe(204);
  expect(offer(t0 + 50 * hour)).toBeUndefined();
});
