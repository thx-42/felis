import type { Database } from "../../db/database.ts";
import type { GatewayService } from "../types.ts";
import { createDiscordAdapter } from "./discord.ts";
import { createImessageAdapter } from "./imessage.ts";
import { createMatrixAdapter } from "./matrix.ts";
import { createSlackAdapter } from "./slack.ts";
import { createTelegramAdapter } from "./telegram.ts";
import { createWhatsAppAdapter } from "./whatsapp.ts";

/** Registers the adapters of the six messaging networks (D-259). */
export function registerDefaultAdapters(
  gateway: GatewayService,
  db: Database,
): void {
  gateway.registerAdapter("telegram", (context) =>
    createTelegramAdapter(context),
  );
  gateway.registerAdapter("discord", (context) =>
    createDiscordAdapter(context),
  );
  gateway.registerAdapter("slack", (context) => createSlackAdapter(context));
  gateway.registerAdapter("whatsapp", (context) =>
    createWhatsAppAdapter(context),
  );
  gateway.registerAdapter("matrix", (context) => createMatrixAdapter(context));
  gateway.registerAdapter("imessage", (context) =>
    createImessageAdapter(context, db),
  );
}
