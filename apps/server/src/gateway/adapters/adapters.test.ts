import { afterEach, test } from "vitest";
import {
  discordInteractionCase,
  discordMessagesCase,
} from "./cases/discord.ts";
import { imessageCase } from "./cases/imessage.ts";
import { matrixFilterCase, matrixThreadSendCase } from "./cases/matrix.ts";
import { registerAdaptersCase } from "./cases/register.ts";
import { slackApprovalCase, slackEventsCase } from "./cases/slack.ts";
import { telegramApprovalCase, telegramTextCase } from "./cases/telegram.ts";
import { cleanupTestContexts } from "./testing.ts";

afterEach(cleanupTestContexts);

test("telegram: text and chunked sends", telegramTextCase);
test("telegram: inline approval callback and ack", telegramApprovalCase);
test("discord: DM and group mentions", discordMessagesCase);
test("discord: button interaction approval", discordInteractionCase);
test("slack: app_mention and DM events, ignoring bots", slackEventsCase);
test("slack: block_actions approval and Block Kit prompt", slackApprovalCase);
test(
  "matrix: filters pre-start and self events, maps threads",
  matrixFilterCase,
);
test("matrix: thread send and typing", matrixThreadSendCase);
test("imessage: send writes a pending outbox row", imessageCase);
test(
  "registerDefaultAdapters registers all six networks",
  registerAdaptersCase,
);
