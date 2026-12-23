import {
  type SpeakRequest,
  speakRequestSchema,
  transcriptSchema,
  type VoiceProvider,
  voiceProviderSchema,
} from "@felis/shared";
import { and, asc, eq, inArray } from "drizzle-orm";
import { type Context, Hono } from "hono";
import type { Logger } from "pino";
import { z } from "zod";
import type { Database } from "../db/database.ts";
import { provider } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import { accountFor } from "../providers/account.ts";
import { apiKeyRefOf } from "../providers/presets.ts";
import type { createVault } from "../vault/vault.ts";
import { speakWith, transcribeWith } from "../voice/voice-calls.ts";
import {
  isVoicePreset,
  listElevenLabsVoices,
  type VoicePreset,
  voiceCatalog,
} from "../voice/voice-catalog.ts";
import { requireMember, type SessionEnv } from "./session.ts";
import { jsonBody } from "./validate.ts";

/** One dictation: about three minutes of 16 kHz WAV, more than the page records. */
export const voiceAudioMaxBytes = 6 * 1024 * 1024;

type Vault = ReturnType<typeof createVault>;
type ProviderRow = typeof provider.$inferSelect;
type VoiceContext = Context<SessionEnv>;

const transcribeQuerySchema = z.object({
  providerId: z.string().min(1),
  model: z.string().min(1),
  language: z.string().min(2).max(10).optional(),
});

function requiredParam(context: VoiceContext, name: string): string {
  const value = context.req.param(name);
  if (!value) throw new AppError("NOT_FOUND", "api:errors.notFound");
  return value;
}

/** A provider of this workspace that can do voice. */
function voiceProviderRow(
  db: Database,
  workspaceId: string,
  providerId: string,
  userId: string,
): { row: ProviderRow; preset: VoicePreset } {
  const row = db
    .select()
    .from(provider)
    .where(
      and(eq(provider.id, providerId), eq(provider.workspaceId, workspaceId)),
    )
    .get();
  if (!row) throw new AppError("NOT_FOUND", "api:errors.providerNotFound");
  if (!isVoicePreset(row.preset)) {
    throw new AppError("INVALID_REQUEST", "providers:errors.notVoiceProvider");
  }
  // What one dictates or hears is paid by an account that serves them.
  return { row: accountFor(db, row, userId), preset: row.preset };
}

async function voiceProvider(
  vault: Vault,
  logger: Logger | undefined,
  row: ProviderRow,
  preset: VoicePreset,
  /** Whose key lists the voices: the row's, or the account lent to it. */
  account: ProviderRow,
): Promise<VoiceProvider> {
  const catalog = voiceCatalog(preset);
  const voices =
    preset === "elevenlabs"
      ? await listElevenLabsVoices(
          {
            baseUrl: row.baseUrl,
            apiKey: vault.resolve(account.workspaceId, apiKeyRefOf(account)),
          },
          logger,
        )
      : catalog.voices;
  return voiceProviderSchema.parse({
    providerId: row.id,
    name: row.name,
    preset,
    dictationModels: catalog.dictationModels,
    readingModels: catalog.readingModels,
    voices,
  });
}

async function listVoiceProviders(
  db: Database,
  vault: Vault,
  logger: Logger | undefined,
  context: VoiceContext,
) {
  const workspaceId = requiredParam(context, "ws");
  requireMember(db, context.var.userId, workspaceId);
  const rows = db
    .select()
    .from(provider)
    .where(
      and(
        eq(provider.workspaceId, workspaceId),
        inArray(provider.preset, ["openai", "elevenlabs"]),
      ),
    )
    .orderBy(asc(provider.name))
    .all();
  const providers: VoiceProvider[] = [];
  for (const row of rows) {
    if (!isVoicePreset(row.preset)) continue;
    try {
      const account = accountFor(db, row, context.var.userId);
      providers.push(
        await voiceProvider(vault, logger, row, row.preset, account),
      );
    } catch (error) {
      // One account without its key, or kept to its owner, hides no other.
      if (!(error instanceof AppError)) throw error;
      logger?.warn({ err: error, provider: row.id }, "voice account skipped");
    }
  }
  return context.json(providers);
}

function audioTooLarge(): AppError {
  return new AppError("AUDIO_TOO_LARGE", "providers:errors.audioTooLarge");
}

async function readAudio(context: VoiceContext): Promise<Uint8Array> {
  const declared = Number(context.req.header("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > voiceAudioMaxBytes) {
    throw audioTooLarge();
  }
  const body = context.req.raw.body;
  if (body === null) return new Uint8Array();
  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > voiceAudioMaxBytes) {
        await reader.cancel();
        throw audioTooLarge();
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return bytes;
}

async function transcribeRoute(
  db: Database,
  vault: Vault,
  context: VoiceContext,
) {
  const workspaceId = requiredParam(context, "ws");
  requireMember(db, context.var.userId, workspaceId);
  const query = transcribeQuerySchema.safeParse(context.req.query());
  if (!query.success) {
    throw new AppError("INVALID_REQUEST", "api:errors.invalidForm");
  }
  const { row, preset } = voiceProviderRow(
    db,
    workspaceId,
    query.data.providerId,
    context.var.userId,
  );
  const audio = await readAudio(context);
  const apiKey = vault.resolve(row.workspaceId, apiKeyRefOf(row));
  const text = await transcribeWith(
    { preset, baseUrl: row.baseUrl, apiKey },
    { audio, model: query.data.model, language: query.data.language },
  );
  return context.json(transcriptSchema.parse({ text }));
}

async function speakRoute(
  db: Database,
  vault: Vault,
  context: VoiceContext,
  request: SpeakRequest,
) {
  const workspaceId = requiredParam(context, "ws");
  requireMember(db, context.var.userId, workspaceId);
  const { row, preset } = voiceProviderRow(
    db,
    workspaceId,
    request.providerId,
    context.var.userId,
  );
  const apiKey = vault.resolve(row.workspaceId, apiKeyRefOf(row));
  const audio = await speakWith(
    { preset, baseUrl: row.baseUrl, apiKey },
    request,
  );
  return new Response(audio.bytes, {
    headers: { "content-type": audio.mediaType },
  });
}

export function voiceRoutes(db: Database, vault: Vault, logger?: Logger) {
  return new Hono<SessionEnv>()
    .get("/workspaces/:ws/voice/providers", (context) =>
      listVoiceProviders(db, vault, logger, context),
    )
    .post("/workspaces/:ws/voice/transcribe", (context) =>
      transcribeRoute(db, vault, context),
    )
    .post(
      "/workspaces/:ws/voice/speak",
      jsonBody(speakRequestSchema),
      (context) => speakRoute(db, vault, context, context.req.valid("json")),
    );
}
