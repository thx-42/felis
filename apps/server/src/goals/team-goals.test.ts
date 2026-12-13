// Goals between agents (D-232): shared out by a chief, or suggested to one.
import { expect, test } from "vitest";
import { act, aim, ask, finish, lead, read, set, start } from "./goal-scene.ts";
import { answersGoal, checksParts } from "./testing.ts";

test("a team shares the work, agrees, and its chief checks the parts", async () => {
  const part = (title: string) => ({
    title,
    objective: title,
    criteria: ["Écrit"],
  });
  const { ws, agentId, seats, cast } = await start({
    Moka: [
      set({ to: "group:Dev" }),
      { text: "À toi." },
      {
        tool: { name: "set_goal", input: { ...part("Écrans"), to: "milo" } },
        also: { name: "set_goal", input: { ...part("API"), to: "sora" } },
      },
      { tool: { name: "wait_for_team", input: {} } },
      { text: "J’attends." },
      checksParts(2),
    ],
    Milo: [
      {
        tool: {
          name: "write_agreement",
          input: { title: "Endpoints", body: "GET /expenses", with: ["sora"] },
        },
      },
      { tool: { name: "wait_for_team", input: {} } },
      { text: "J’attends Sora." },
      finish,
      { text: "Rendu." },
    ],
    Sora: [
      {
        tool: {
          name: "tell_team",
          input: { text: "@milo je prends l’API", to: ["milo"] },
        },
      },
      { tool: { name: "wait_for_team", input: {} } },
      { text: "J’attends Milo." },
      { tool: { name: "accept_agreement", input: { title: "endpoints" } } },
      finish,
      { text: "Rendu." },
    ],
  });
  const groupId = lead(ws, seats.moka, seats.milo, seats.sora);
  await ask(agentId, "/goal une app de dépenses");
  const done = await act(ws, "/launch");
  expect(done.groupId).toBe(groupId);
  expect(done.parts.map((one) => [one.title, one.status])).toEqual([
    ["Faire une app", "done"],
    ["Écrans", "done"],
    ["API", "done"],
  ]);
  expect(done.messages.map((one) => one.body)).toEqual([
    "@milo je prends l’API",
  ]);
  const [deal] = done.agreements;
  expect(deal?.title).toBe("Endpoints");
  expect(deal?.parties.every((one) => one.accepted)).toBe(true);
  // What is agreed is given again to those it concerns.
  expect(cast.seen("Milo").at(-1)).toContain("GET /expenses");
});

test("an agent sets goals under it only, and suggests them to any chief", async () => {
  const { ws, agentId, seats, cast } = await start({
    Moka: [
      set({ to: "sora" }),
      {
        tool: {
          name: "propose_goal",
          input: { ...aim, to: "group:Dev", message: "Pour ton équipe ?" },
        },
      },
      { text: "Proposé." },
    ],
    Milo: [
      answersGoal({ accept: true, criteria: ["Elle démarre", "En 5 s"] }),
      { text: "Je le prends." },
    ],
  });
  lead(ws, seats.milo, seats.sora);
  await ask(agentId, "Fais faire l’app");
  expect(cast.seen("Moka")[1]).toContain("propose_goal");
  const row = await read(ws);
  // The chief took it, and the human still has to agree.
  expect(row.parts[0]?.status).toBe("approval");
  expect(row.parts[0]?.memberId).toBe(seats.milo);
  expect(row.parts[0]?.criteria.map((one) => one.text)).toContain("En 5 s");
  expect(row.createdByMemberId).toBe(seats.moka);
});
