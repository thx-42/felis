import {
  type AgentSummary,
  agentAppearanceSchema,
  type ComputerAgent,
  type WorkspaceComputer,
} from "@felis/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { ComputersList } from "./computers-page.tsx";

const agent = (id: string, name: string, workspaceId = "w1") =>
  ({
    id,
    workspaceId,
    name,
    handle: id,
    appearance: agentAppearanceSchema.parse({ hue: 1, pattern: "solid" }),
  }) as AgentSummary;

const agents = new Map([
  ["a1", agent("a1", "Boby")],
  ["a2", agent("a2", "Eva")],
  // Known here because it may work here, but of another workspace.
  ["a3", agent("a3", "Zoé", "w2")],
]);

const seat = (overrides: Partial<ComputerAgent>): ComputerAgent => ({
  agentId: "a1",
  state: "asleep",
  activity: null,
  asleepSince: null,
  takenOver: false,
  ...overrides,
});

function show(overrides: Partial<WorkspaceComputer>): string {
  const computer: WorkspaceComputer = {
    id: "c1",
    name: null,
    number: 1,
    state: "running",
    asleepSince: null,
    memoryMb: 2048,
    sleepAfterMinutes: 15,
    localNetwork: false,
    agents: [],
    ...overrides,
  };
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <ComputersList
        workspaceId="w1"
        computers={[computer]}
        agents={agents}
        onOpen={() => undefined}
        onWrite={() => undefined}
        onAdd={() => undefined}
      />
    </QueryClientProvider>,
  );
}

test("says what each agent of a computer is doing", () => {
  const html = show({
    agents: [
      seat({ state: "working", activity: "browser" }),
      seat({ agentId: "a2", asleepSince: Date.now() - 2 * 3_600_000 }),
    ],
  });
  expect(html).toContain("Allumé");
  expect(html).toContain("Navigateur");
  expect(html).toMatch(/Dort depuis 2\sh/);
  expect(html).toContain("Endormir");
  expect(html).toContain("Nouvel ordinateur");
});

test("a sleeping computer offers to wake it, if an agent may use it", () => {
  const sleeping = show({ state: "stopped", agents: [seat({})] });
  expect(sleeping).toContain("Réveiller");
  expect(sleeping).not.toContain('disabled=""');
  const empty = show({ state: "stopped" });
  expect(empty).not.toContain("Réveiller");
  expect(empty).toContain("Qui s’en sert ?");
  expect(empty).toMatch(/Boby<\/button>/);
  expect(empty).toMatch(/Eva<\/button>/);
  expect(empty).not.toContain("Zoé");
});
