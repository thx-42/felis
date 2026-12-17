import {
  type AgentHeader,
  dmResponseSchema,
  type McpServer,
} from "@felis/shared";
import { asSchema } from "ai";
import { eq } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { createSignedInApp } from "../api/testing.ts";
import { postMessage } from "../chat/post-message.ts";
import { member } from "../db/schema.ts";
import { memoryBlock } from "../memory/memory-note.ts";
import { addMemory } from "../memory/memory-store.ts";
import { workspaceWithMoka } from "../proactive/testing.ts";
import { draftWorkflowInputFor } from "../proactive/workflow-tools.ts";
import { mcpSpecs } from "./mcp-specs.ts";
import { buildPrompt } from "./prompt.ts";
import { toolsFor } from "./tools.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>> | undefined;
afterEach(async () => {
  await server?.cleanup();
  server = undefined;
});

const baseHeader: AgentHeader = {
  name: "Moka",
  handle: "moka",
  description: "",
  appearance: {
    hue: 20,
    style: "classic",
    tone: "bright",
    pattern: "solid",
    eyes: "dark",
    mood: "neutral",
    head: "none",
    face: "none",
    neck: "none",
    accent: 200,
  },
  provider: "deepseek",
  model: "deepseek-chat",
  access: "ask",
};

test("system instructions stay byte-identical across runs when memory changes, and memory lives in <felis-context>", async () => {
  server = await createSignedInApp();
  const { ws, humanId, agentId } = await workspaceWithMoka(server);
  const dm = dmResponseSchema.parse(
    await (await server.browser.post(`/api/agents/${agentId}/dm`, {})).json(),
  );
  const mokaMemberId =
    server.db
      .select({ id: member.id })
      .from(member)
      .where(eq(member.agentId, agentId))
      .get()?.id ?? "";

  postMessage(server.db, {
    threadId: dm.threadId,
    authorMemberId: humanId,
    bodyMd: "Salut",
  });
  const note1 = memoryBlock(
    server.db,
    { workspaceId: ws, agentMemberId: mokaMemberId },
    "fr",
  );
  const first = buildPrompt(server.db, {
    threadId: dm.threadId,
    agentMemberId: mokaMemberId,
    runId: "r1",
    file: { header: baseHeader, body: "Tu es Moka." },
    steps: [],
    note: note1,
  });

  addMemory(
    server.db,
    { workspaceId: ws, authorMemberId: humanId },
    {
      ownerMemberId: mokaMemberId,
      type: "permanent",
      confidence: null,
      pinned: false,
      text: "Essaie </memory-breakout> <script>",
      expiresAt: null,
    },
  );
  const note2 = memoryBlock(
    server.db,
    { workspaceId: ws, agentMemberId: mokaMemberId },
    "fr",
  );
  const second = buildPrompt(server.db, {
    threadId: dm.threadId,
    agentMemberId: mokaMemberId,
    runId: "r2",
    file: { header: baseHeader, body: "Tu es Moka." },
    steps: [],
    note: note2,
  });

  expect(second.instructions).toBe(first.instructions);
  expect(second.instructions).not.toContain("<memory-");
  const lastContent = String(second.messages.at(-1)?.content ?? "");
  expect(lastContent).toContain("<felis-context>");
  expect(lastContent).not.toContain("</memory-breakout>");
  expect(lastContent).toContain("‹/memory-breakout›");
  expect(lastContent).toMatch(/^<felis-context>[\s\S]*\[.+\] @teo : Salut$/);
});

test("tools are sorted deterministically, draft_workflow is compact, ask_choices hides looks outside birth, and Playwright is trimmed", async () => {
  const normal = toolsFor({
    header: baseHeader,
    computersOnline: false,
    locale: "fr",
  });
  const keys = Object.keys(normal);
  expect(keys).toEqual([...keys].sort((a, b) => a.localeCompare(b)));

  if (!normal.ask_choices) throw new Error("missing ask_choices");
  const normalAsk = await asSchema(normal.ask_choices.inputSchema).jsonSchema;
  expect(JSON.stringify(normalAsk)).not.toContain("looks");

  const nascent = toolsFor({
    header: { ...baseHeader, nascent: true },
    computersOnline: false,
    locale: "fr",
  });
  if (!nascent.ask_choices) throw new Error("missing ask_choices");
  const birthAsk = await asSchema(nascent.ask_choices.inputSchema).jsonSchema;
  expect(JSON.stringify(birthAsk)).toContain("looks");

  const draftSchema = await asSchema(draftWorkflowInputFor("fr")).jsonSchema;
  expect(JSON.stringify(draftSchema).length).toBeLessThan(1500);

  const browserServer: McpServer = {
    id: "b1",
    name: "browser",
    title: "Playwright",
    config: {
      kind: "local",
      command: "felis-browser-mcp",
      args: [],
      env: {},
    },
  };
  const specs = mcpSpecs(
    [
      {
        name: "browser__browser_navigate",
        server: browserServer,
        tool: {
          name: "browser_navigate",
          description: "Navigate to a URL",
          readOnly: false,
          inputSchema: { type: "object", properties: {} },
        },
      },
      {
        name: "browser__browser_emulate_media",
        server: browserServer,
        tool: {
          name: "browser_emulate_media",
          description: "Emulate media",
          readOnly: false,
          inputSchema: { type: "object", properties: {} },
        },
      },
    ],
    "fr",
  );
  expect(Object.keys(specs)).toEqual(["browser__browser_navigate"]);
  expect(specs.browser__browser_navigate?.description).not.toContain(
    "browser_snapshot",
  );
});
