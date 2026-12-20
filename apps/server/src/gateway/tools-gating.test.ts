import { agentFileSchema, agentHeaderSchema } from "@felis/shared";
import { afterEach, expect, test } from "vitest";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import {
  channel,
  gatewayChat,
  gatewayConnection,
  thread,
} from "../db/schema.ts";
import { translate } from "../i18n/i18n.ts";
import { memberHandles } from "../runs/member-handles.ts";
import { instructions, threadContext } from "../runs/prompt.ts";
import { toolsFor } from "../runs/tools.ts";
import { cleanupScenes, createScene, type Scene } from "./testing.ts";

afterEach(cleanupScenes);

const header = agentHeaderSchema.parse({
  handle: "moka",
  provider: "deepseek",
  model: "deepseek-chat",
  name: "Moka",
  description: "",
  appearance: { hue: 240, pattern: "solid" },
  computer: true,
});

const file = agentFileSchema.parse({
  header: {
    handle: "moka",
    provider: "deepseek",
    model: "deepseek-chat",
    name: "Moka",
    description: "",
    appearance: { hue: 240, pattern: "solid" },
  },
  body: "Tu es Moka.",
});

function seedThread(db: Database, scene: Scene, name: string) {
  const channelId = newId();
  const threadId = newId();
  const now = new Date();
  db.insert(channel)
    .values({
      id: channelId,
      workspaceId: scene.ids.ws,
      kind: "room",
      name,
    })
    .run();
  db.insert(thread)
    .values({
      id: threadId,
      channelId,
      title: name,
      createdByMemberId: scene.ids.ownerMemberId,
      createdAt: now,
    })
    .run();
  return { channelId, threadId };
}

function addGatewayChat(
  scene: Scene,
  channelId: string,
  threadId: string,
): void {
  const connectionId = newId();
  const now = new Date();
  scene.db
    .insert(gatewayConnection)
    .values({
      id: connectionId,
      workspaceId: scene.ids.ws,
      network: "telegram",
      name: "Maison",
      agentMemberId: scene.ids.mokaMemberId,
      createdAt: now,
      updatedAt: now,
    })
    .run();
  scene.db
    .insert(gatewayChat)
    .values({
      id: newId(),
      connectionId,
      externalChatId: "chat-1",
      channelId,
      threadId,
      createdAt: now,
      updatedAt: now,
    })
    .run();
}

test("gateway runs omit interactive, handover, Mac and vault tools, keeping the rest", () => {
  const common = {
    header,
    computersOnline: true,
    locale: "fr" as const,
    mac: true,
    spawner: true,
    projects: true,
  };
  const names = Object.keys(toolsFor({ ...common, gateway: true }));
  const omitted = [
    "show_ui",
    "show_html",
    "ask_choices",
    "propose_profile",
    "propose_agent",
    "propose_mcp_server",
    "propose_workflow",
    "propose_project",
    "request_handover",
    "mac_start",
    "mac_screenshot",
    "mac_click",
    "list_secrets",
  ];
  for (const name of omitted) expect(names).not.toContain(name);
  const kept = [
    "send_file",
    "ask_user",
    "bash",
    "read_file",
    "create_artifact",
    "edit_artifact",
    "remember",
    "search_memory",
    "search_library",
    "write_note",
    "list_board",
    "list_rooms",
    "list_skills",
  ];
  for (const name of kept) expect(names).toContain(name);
  const normal = Object.keys(toolsFor({ ...common, gateway: false }));
  expect(normal).not.toContain("send_file");
  for (const name of [
    "show_ui",
    "show_html",
    "ask_choices",
    "request_handover",
    "mac_start",
    "list_secrets",
    "propose_project",
  ]) {
    expect(normal).toContain(name);
  }
});

test("gateway runs expose send_file even without a computer", () => {
  const { computer: _omit, ...headerWithoutComputer } = header;
  const names = Object.keys(
    toolsFor({
      header: headerWithoutComputer,
      computersOnline: false,
      locale: "fr",
      gateway: true,
    }),
  );
  expect(names).toContain("send_file");
});

test("instructions include the gateway context only in a gateway thread", async () => {
  const s = await createScene();
  const { channelId, threadId } = seedThread(s.db, s, "general");
  addGatewayChat(s, channelId, threadId);
  const handles = memberHandles(s.db, s.ids.ws);
  const present = [...handles.keys()];
  const context = threadContext(s.db, threadId);
  expect(context.gateway).toMatchObject({
    network: "telegram",
    connectionName: "Maison",
    workspaceId: s.ids.ws,
  });
  const line = translate("fr", "gateway:prompt.gatewayContext", {
    network: "telegram",
    connectionName: "Maison",
    origin: process.env.FELIS_ORIGIN || "http://localhost:8787",
    workspaceId: s.ids.ws,
  });
  expect(instructions(context, file, handles, [], present)).toContain(line);
  const plain = seedThread(s.db, s, "plain");
  const plainContext = threadContext(s.db, plain.threadId);
  expect(plainContext.gateway).toBeUndefined();
  const plainText = instructions(plainContext, file, handles, [], present);
  expect(plainText).not.toContain(line);
});
