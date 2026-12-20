import { AppError } from "../../errors.ts";
import type { GatewayAdapter, GatewayAdapterContext } from "../types.ts";
import {
  createWhatsAppBaileysAdapter,
  type WhatsAppBaileysDeps,
} from "./whatsapp-baileys.ts";
import {
  createWhatsAppAgentAdapter,
  createWhatsAppCloudAdapter,
  type WhatsAppAgentDeps,
  type WhatsAppCloudDeps,
} from "./whatsapp-cloud.ts";

export type WhatsAppDeps = {
  baileys?: WhatsAppBaileysDeps | undefined;
  cloud?: WhatsAppCloudDeps | undefined;
  agent?: WhatsAppAgentDeps | undefined;
};

export function createWhatsAppAdapter(
  context: GatewayAdapterContext,
  deps: WhatsAppDeps = {},
): GatewayAdapter {
  switch (context.connection.mode) {
    case "cloud":
      return createWhatsAppCloudAdapter(context, deps.cloud);
    case "agent":
      return createWhatsAppAgentAdapter(context, deps.agent);
    case "phone":
    case "qr":
    case "default":
      return createWhatsAppBaileysAdapter(context, deps.baileys);
    default:
      throw new AppError("INVALID_GATEWAY_CONFIG", "common:errors.internal", {
        cause: new Error(
          `Unsupported WhatsApp mode: ${context.connection.mode}`,
        ),
      });
  }
}
