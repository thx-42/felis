import { type AgentHeader, agentHeaderSchema } from "@felis/shared";
import { expect, test } from "vitest";
import { computerNote } from "./computer-note.ts";
import type { McpRunTool } from "./mcp-catalog.ts";

const header = (powers: Partial<AgentHeader>): AgentHeader =>
  agentHeaderSchema.parse({
    handle: "moka",
    name: "Moka",
    description: "Assistant",
    appearance: { hue: 10, pattern: "solid" },
    provider: "p",
    model: "m",
    ...powers,
  });

const browser: McpRunTool = {
  name: "browser__browser_navigate",
  server: {
    id: "s",
    name: "browser",
    title: "Playwright",
    config: { kind: "local", command: "felis-browser-mcp", args: [], env: {} },
  },
  tool: {
    name: "browser_navigate",
    description: "Opens a page.",
    readOnly: false,
    inputSchema: { type: "object", properties: {} },
  },
};

const note = (powers: Partial<AgentHeader>, offered: McpRunTool[] = []) =>
  computerNote(header(powers), { online: true, offered }, "fr");

test("an agent with a browser is told its computer is the browser first", () => {
  const text = note({ computer: true, mcp: [{ server: "browser" }] }, [
    browser,
  ]);
  expect(text).toContain("`browser_navigate`");
  expect(text).toContain("`curl`");
});

test("an agent is only told of what it has", () => {
  expect(note({ computer: true })).toContain("pas de navigateur");
  expect(note({})).toBeUndefined();
  // Its server did not answer: another note says so.
  expect(
    note({ computer: true, mcp: [{ server: "browser" }] }),
  ).toBeUndefined();
});
