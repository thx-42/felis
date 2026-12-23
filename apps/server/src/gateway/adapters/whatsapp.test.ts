import { afterEach, test } from "vitest";
import {
  agentBetaCase,
  agentEndpointCase,
  agentWebhookCase,
} from "./cases/whatsapp-agent.ts";
import {
  baileysBrowserCase,
  baileysDocumentCase,
  baileysFileCase,
  baileysMessagesCase,
  baileysPhonePairingCase,
  baileysQrCase,
  baileysWrappedCase,
} from "./cases/whatsapp-baileys.ts";
import {
  cloudDuplicateCase,
  cloudFailedMessageCase,
  cloudFileCase,
  cloudFileFailureCase,
  cloudInboundCase,
  cloudOutboundCase,
  cloudVerifyCase,
} from "./cases/whatsapp-cloud.ts";
import { cleanupTestContexts } from "./testing.ts";

afterEach(cleanupTestContexts);

test("baileys: phone pairing code and auth directory", baileysPhonePairingCase);
test("baileys: QR code and connected auth states", baileysQrCase);
test("baileys: DM and group mapping, send and typing", baileysMessagesCase);
test(
  "baileys: reads wrapped messages and mentions in a caption",
  baileysWrappedCase,
);
test("baileys: sendFile uses the native document send", baileysFileCase);
test("baileys: socket config announces felis", baileysBrowserCase);
test("baileys: native file sends a document payload", baileysDocumentCase);
test("cloud: verifies the webhook challenge", cloudVerifyCase);
test("cloud: checks the HMAC signature and reads messages", cloudInboundCase);
test("cloud: ignores a webhook message already received", cloudDuplicateCase);
test("cloud: takes a message again after a failure", cloudFailedMessageCase);
test("cloud: sends text through the Graph API", cloudOutboundCase);
test("cloud: uploads media and sends a document", cloudFileCase);
test("cloud: reports a failed media upload", cloudFileFailureCase);
test("agent beta: resolves its key and refuses sends", agentBetaCase);
test("agent beta: checks the Bearer key and reads events", agentWebhookCase);
test("agent beta: sends once an endpoint is injected", agentEndpointCase);
