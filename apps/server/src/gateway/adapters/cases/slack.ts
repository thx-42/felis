import { expect } from "vitest";
import { createSlackAdapter } from "../slack.ts";
import { createTestContext, tick } from "../testing.ts";
import { fakeSlack } from "../testing-ports.ts";

export async function slackEventsCase(): Promise<void> {
  const made = await createTestContext({
    network: "slack",
    secrets: { botToken: "xoxb-test", appToken: "xapp-test" },
  });
  const fake = fakeSlack("UBOT");
  const adapter = createSlackAdapter(made.context, {
    createPort: (botToken, appToken) => {
      expect([botToken, appToken]).toEqual(["xoxb-test", "xapp-test"]);
      return fake.port;
    },
  });
  await adapter.start();
  expect(fake.started).toBe(true);
  fake.emitEvent({
    kind: "app_mention",
    channelId: "C1",
    userId: "U1",
    userLabel: "Léo",
    text: "<@UBOT> bonjour",
    ts: "111.1",
    threadTs: "100.0",
  });
  fake.emitEvent({
    kind: "message",
    channelId: "C2",
    channelType: "im",
    userId: "U1",
    text: "privé",
    ts: "222.2",
  });
  fake.emitEvent({
    kind: "message",
    channelId: "C1",
    userId: "UBOT",
    text: "moi",
    ts: "333.3",
    botId: "B1",
  });
  await tick();
  expect(made.messages).toHaveLength(2);
  expect(made.messages[0]).toMatchObject({
    externalMessageId: "111.1",
    externalChatId: "C1",
    externalThreadId: "100.0",
    externalUserId: "U1",
    externalLabel: "Léo",
    bodyText: "<@UBOT> bonjour",
    botExternalId: "UBOT",
    isGroup: true,
    mentionedBot: true,
  });
  expect(made.messages[1]).toMatchObject({
    externalChatId: "C2",
    isGroup: false,
    mentionedBot: true,
  });
}

export async function slackCommandCase(): Promise<void> {
  const made = await createTestContext({
    network: "slack",
    secrets: { botToken: "xoxb-test", appToken: "xapp-test" },
  });
  const fake = fakeSlack("UBOT");
  const adapter = createSlackAdapter(made.context, {
    createPort: () => fake.port,
  });
  await adapter.start();
  let acked = 0;
  fake.emitCommand({
    command: "/felis-status",
    text: "",
    channelId: "C1",
    userId: "U1",
    userLabel: "Léo",
    triggerId: "tr-1",
    async ack() {
      acked += 1;
    },
  });
  await tick();
  expect(acked).toBe(1);
  expect(made.messages[0]).toMatchObject({
    externalMessageId: "tr-1",
    externalChatId: "C1",
    externalUserId: "U1",
    bodyText: "/status",
    mentionedBot: true,
  });
  fake.emitCommand({
    command: "/agent",
    text: "moka",
    channelId: "C1",
    userId: "U1",
    userLabel: "Léo",
    triggerId: "tr-2",
    async ack() {
      acked += 1;
    },
  });
  await tick();
  expect(acked).toBe(2);
  expect(made.messages[1]).toMatchObject({ bodyText: "/agent moka" });
}

export async function slackApprovalCase(): Promise<void> {
  const made = await createTestContext({
    network: "slack",
    secrets: { botToken: "xoxb-test", appToken: "xapp-test" },
  });
  const fake = fakeSlack("UBOT");
  const adapter = createSlackAdapter(made.context, {
    createPort: () => fake.port,
  });
  await adapter.start();
  let acked = 0;
  fake.emitAction({
    actionId: "gw_allow",
    value: "tc-9",
    channelId: "C1",
    threadTs: "100.0",
    userId: "U1",
    userLabel: "Léo",
    async ack() {
      acked += 1;
    },
  });
  await tick();
  expect(made.approvals[0]).toMatchObject({
    toolCallId: "tc-9",
    allow: true,
    externalChatId: "C1",
    externalThreadId: "100.0",
    externalUserId: "U1",
  });
  expect(acked).toBe(1);
  await adapter.sendApproval?.({
    externalChatId: "C1",
    toolCallId: "tc-9",
    summary: "git push",
    allowLabel: "Autoriser",
    denyLabel: "Refuser",
  });
  expect(fake.approvals[0]?.summary).toBe("git push");
  expect(
    fake.approvals[0]?.buttons.map((button) => [button.actionId, button.value]),
  ).toEqual([
    ["gw_allow", "tc-9"],
    ["gw_deny", "tc-9"],
  ]);
}

export async function slackFileCase(): Promise<void> {
  const made = await createTestContext({
    network: "slack",
    secrets: { botToken: "xoxb-test", appToken: "xapp-test" },
  });
  const fake = fakeSlack("UBOT");
  const adapter = createSlackAdapter(made.context, {
    createPort: () => fake.port,
  });
  await adapter.start();
  if (!adapter.sendFile) throw new Error("slack adapter cannot send files");
  const image = {
    name: "photo.png",
    mimeType: "image/png",
    bytes: Buffer.from("png-bytes"),
  };
  await adapter.sendFile(
    { externalChatId: "C1", externalThreadId: "100.0" },
    image,
  );
  const document = {
    name: "report.pdf",
    mimeType: "application/pdf",
    bytes: Buffer.from("pdf-bytes"),
  };
  await adapter.sendFile({ externalChatId: "C1" }, document);
  expect(fake.files).toEqual([
    { channelId: "C1", file: image, threadTs: "100.0" },
    { channelId: "C1", file: document, threadTs: undefined },
  ]);
}
