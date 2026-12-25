// A goal whose agent was deleted goes on with another one (D-240).
import { expect, test } from "vitest";
import {
  act,
  ask,
  browser,
  finish,
  idle,
  read,
  rootId,
  set,
  start,
} from "./goal-scene.ts";

test("what a deleted agent had in hand is handed to another, who ends it", async () => {
  const { ws, agentId, seats } = await start({
    Moka: [set(), { text: "À toi." }],
    Milo: [finish, { text: "Rendu." }],
  });
  await ask(agentId, "/goal une app");
  const handOver = (from: string, to: string) =>
    browser().post(`/api/workspaces/${ws}/goals/${rootId()}/handover`, {
      from,
      assignee: { kind: "member", memberId: to },
    });
  await browser().get(`/api/agents/${agentId}`, { method: "DELETE" });
  expect((await act(ws, "/launch")).paused).toBe("error");

  // An agent with no part has nothing to hand over, and one that is gone takes nothing.
  expect((await handOver(seats.milo, seats.sora)).status).toBe(400);
  expect((await handOver(seats.moka, seats.moka)).status).toBe(404);

  expect((await handOver(seats.moka, seats.milo)).status).toBe(200);
  await idle();
  const after = await read(ws);
  expect(after.paused).toBeNull();
  expect(after.parts[0]).toMatchObject({
    memberId: seats.milo,
    status: "done",
  });
});
