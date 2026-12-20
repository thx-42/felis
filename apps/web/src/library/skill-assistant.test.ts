import { expect, test } from "vitest";
import { skillAgents } from "./skill-assistant.tsx";

test("skill creation offers only ready agents whose DMs belong to this workspace", () => {
  const agent = { id: "a", name: "Byte", workspaceId: "work" };
  expect(
    skillAgents(
      [
        agent,
        { ...agent, id: "b", workspaceId: "home" },
        { ...agent, id: "c", nascent: true },
      ],
      "work",
    ),
  ).toEqual([{ id: "a", label: "Byte" }]);
});
