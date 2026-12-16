import { afterEach, test } from "vitest";
import {
  agentBetaCase,
  agentEndpointCase,
  agentWebhookCase,
} from "./cases/whatsapp-agent.ts";
import {
  baileysBrowserCase,
  baileysMessagesCase,
  baileysPhonePairingCase,
  baileysQrCase,
} from "./cases/whatsapp-baileys.ts";
import {
  cloudInboundCase,
  cloudOutboundCase,
  cloudVerifyCase,
} from "./cases/whatsapp-cloud.ts";
import { cleanupTestContexts } from "./testing.ts";

afterEach(cleanupTestContexts);

test("baileys: phone pairing code and auth directory", baileysPhonePairingCase);
test("baileys: QR code and connected auth states", baileysQrCase);
test("baileys: DM and group mapping, send and typing", baileysMessagesCase);
test("baileys: socket config announces felis", baileysBrowserCase);
test("cloud: verifies the webhook challenge", cloudVerifyCase);
test("cloud: checks the HMAC signature and reads messages", cloudInboundCase);
test("cloud: sends text through the Graph API", cloudOutboundCase);
test("agent beta: resolves its key and refuses sends", agentBetaCase);
test("agent beta: checks the Bearer key and reads events", agentWebhookCase);
test("agent beta: sends once an endpoint is injected", agentEndpointCase);
