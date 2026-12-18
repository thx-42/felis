import { expect, test } from "vitest";
import { agentSearchSchema, visibleAgentTabs } from "./agent-tabs.tsx";

test("only personal agents see the memory and library tabs", () => {
  expect(visibleAgentTabs(true)).toContain("memory");
  expect(visibleAgentTabs(true)).toContain("library");
  expect(visibleAgentTabs(false)).not.toContain("memory");
  expect(visibleAgentTabs(false)).not.toContain("library");
  expect(visibleAgentTabs(false)).toContain("profile");
});

test("an agent page keeps the open note in its address", () => {
  const parsed = agentSearchSchema.parse({
    tab: "library",
    note: "Journal",
  });
  expect(parsed.tab).toBe("library");
  expect(parsed.note).toBe("Journal");
  expect(agentSearchSchema.parse({ tab: "nope" }).tab).toBeUndefined();
});
