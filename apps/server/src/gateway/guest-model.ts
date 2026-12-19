import { apiKeyPresetSchema, type Locale } from "@felis/shared";
import { generateText, type ModelMessage } from "ai";
import { and, eq, isNull } from "drizzle-orm";
import { z } from "zod";
import { readSeatFile, seatOf } from "../agents/seat.ts";
import type { Database } from "../db/database.ts";
import { provider } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { translate } from "../i18n/i18n.ts";
import { apiKeyRefOf, conversationHeaders } from "../providers/presets.ts";
import { recordProviderUsage, requireBudget } from "../providers/token-cap.ts";
import { apiKeyModel } from "../runs/model.ts";
import type { RuntimeDeps } from "./runtime-base.ts";
import {
  type ConnectionRow,
  forbidden,
  requireAgentHandle,
} from "./store-helpers.ts";

/** Only a workspace API model. Subscription CLIs and borrowed accounts have personal state. */
export async function guestModel(
  db: Database,
  connection: ConnectionRow,
  memberId: string,
) {
  const { workspaceId } = connection;
  const { header } = await readSeatFile(db, memberId);
  const seat = seatOf(db, memberId);
  if (!seat || seat.away || seat.workspaceId !== workspaceId) forbidden();
  requireAgentHandle(db, workspaceId, memberId);
  const source = db
    .select()
    .from(provider)
    .where(
      and(
        eq(provider.workspaceId, workspaceId),
        eq(provider.name, header.provider),
        isNull(provider.lentFromId),
        eq(provider.ownerOnly, false),
      ),
    )
    .get();
  const preset = apiKeyPresetSchema.safeParse(source?.preset);
  if (!source?.apiKeyRef || !preset.success || preset.data === "elevenlabs") {
    throw new AppError("INVALID_REQUEST", "gateway:guest.provider");
  }
  return {
    source,
    preset: preset.data,
    model: header.model,
    name: header.name,
  };
}

export async function guestReply(
  deps: RuntimeDeps,
  connection: ConnectionRow,
  guest: { id: string; agentMemberId: string },
  messages: ModelMessage[],
  locale: Locale,
  active: () => boolean,
) {
  const { source, preset, model, name } = await guestModel(
    deps.db,
    connection,
    guest.agentMemberId,
  );
  if (!active()) return;
  requireBudget(deps.db, source);
  const result = await generateText({
    model: (deps.modelFactory ?? apiKeyModel)({
      providerName: source.name,
      baseUrl: source.baseUrl,
      apiKey: deps.vault.resolve(source.workspaceId, apiKeyRefOf(source)),
      modelId: model,
      preset,
      headers: conversationHeaders(preset, guest.id),
    }),
    instructions: translate(locale, "gateway:guest.prompt", { name }),
    messages,
    maxOutputTokens: 1024,
    maxRetries: 0,
    abortSignal: AbortSignal.timeout(60000),
  });
  recordProviderUsage(deps.db, source.id, result.totalUsage);
  return z.string().trim().min(1).parse(result.text).slice(0, 3800);
}
