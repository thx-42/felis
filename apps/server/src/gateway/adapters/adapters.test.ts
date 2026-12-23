import { afterEach, test } from "vitest";
import {
  discordCommandsCase,
  discordFileCase,
  discordInteractionCase,
  discordMessagesCase,
} from "./cases/discord.ts";
import { imessageCase } from "./cases/imessage.ts";
import {
  imessagePhotonInboundCase,
  imessagePhotonMissingSecretCase,
  imessagePhotonSendStopCase,
} from "./cases/imessage-photon.ts";
import {
  matrixFileCase,
  matrixFilterCase,
  matrixThreadSendCase,
} from "./cases/matrix.ts";
import { registerAdaptersCase } from "./cases/register.ts";
import {
  slackApprovalCase,
  slackCommandCase,
  slackEventsCase,
  slackFileCase,
} from "./cases/slack.ts";
import {
  telegramApprovalCase,
  telegramCommandFailureCase,
  telegramCommandsCase,
  telegramFileCase,
  telegramStreamingCase,
  telegramStreamingEditCase,
  telegramStreamingGroupCase,
  telegramTextCase,
} from "./cases/telegram.ts";
import {
  telegramPollingRetryCase,
  telegramStreamingRaceCase,
} from "./cases/telegram-recovery.ts";
import { cleanupTestContexts } from "./testing.ts";

afterEach(cleanupTestContexts);

test("telegram: text and chunked sends", telegramTextCase);
test(
  "telegram: sends images as photos and other files as documents",
  telegramFileCase,
);
test("telegram: registers slash commands and survives failures", async () => {
  await telegramCommandsCase();
  await telegramCommandFailureCase();
});
test("telegram: inline approval callback and ack", telegramApprovalCase);
test(
  "telegram: retries polling after a transient failure",
  telegramPollingRetryCase,
);
test(
  "telegram streaming: the final text waits for an update still being sent",
  telegramStreamingRaceCase,
);
test(
  "telegram streaming: drafts are throttled and the final text persists",
  telegramStreamingCase,
);
test(
  "telegram streaming: edit fallback and long replies continue in messages",
  telegramStreamingEditCase,
);
test(
  "telegram streaming: groups use edits, never drafts",
  telegramStreamingGroupCase,
);
test("discord: DM and group mentions", discordMessagesCase);
test("discord: registers commands and maps interactions", discordCommandsCase);
test("discord: button interaction approval", discordInteractionCase);
test("discord: sends files to their thread channel", discordFileCase);
test("slack: app_mention and DM events, ignoring bots", slackEventsCase);
test("slack: slash commands ack and reach onMessage", slackCommandCase);
test("slack: block_actions approval and Block Kit prompt", slackApprovalCase);
test("slack: uploads files to the channel thread", slackFileCase);
test(
  "matrix: filters pre-start and self events, maps threads",
  matrixFilterCase,
);
test("matrix: thread send and typing", matrixThreadSendCase);
test("matrix: sends images and documents in threads", matrixFileCase);
test("imessage: send writes a pending outbox row", imessageCase);
test(
  "imessage photon: maps direct and group messages",
  imessagePhotonInboundCase,
);
test(
  "imessage photon: chunks sends and stops the port",
  imessagePhotonSendStopCase,
);
test(
  "imessage photon: missing project secret is a clear error",
  imessagePhotonMissingSecretCase,
);
test(
  "registerDefaultAdapters registers all six networks",
  registerAdaptersCase,
);
