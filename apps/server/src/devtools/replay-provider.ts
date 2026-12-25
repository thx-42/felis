import {
  apiKeyPresetSchema,
  type DevtoolsReplayInput,
  type ReplayToolCall,
} from "@felis/shared";
import {
  isDeepEqualData,
  type JSONSchema7,
  jsonSchema,
  type ToolSet,
  tool,
} from "ai";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { provider } from "../db/schema.ts";
import { AppError } from "../errors.ts";
import type { Pricing } from "../providers/pricing.ts";
import { requireWithinLimits } from "../providers/turn-allowed.ts";
import type { RecordedTool } from "./replay-step.ts";

export type ProviderRow = typeof provider.$inferSelect;

const schemaRecord = z.record(z.string(), z.unknown());

/** The recorded tool list, with no execute: a replayed call is never run. */
export function replayTools(tools: RecordedTool[]): ToolSet {
  return Object.fromEntries(
    tools.map((entry) => {
      const parsed = schemaRecord.safeParse(entry.inputSchema);
      const inputSchema = jsonSchema(
        (parsed.success ? parsed.data : { type: "object" }) as JSONSchema7,
      );
      return [
        entry.name,
        tool({
          ...(entry.description ? { description: entry.description } : {}),
          inputSchema,
        }),
      ];
    }),
  );
}

/** The limits a new turn meets; a replay is no turn, so none is written. */
export function checkLimits(
  deps: { db: Database; pricing?: Pricing | undefined },
  input: { threadId: string; workspaceId: string; agentMemberId: string },
  account: ProviderRow,
): void {
  requireWithinLimits(deps, { runId: newId(), ...input }, account);
}

/** The chosen API-key provider and model, else the recorded request's own. */
export function chosenProvider(
  db: Database,
  workspaceId: string,
  input: DevtoolsReplayInput,
  original: { provider: ProviderRow | undefined; model: string },
): { named: ProviderRow; model: string } {
  let named: ProviderRow | undefined;
  let model: string;
  if (input.model) {
    named = db
      .select()
      .from(provider)
      .where(
        and(
          eq(provider.workspaceId, workspaceId),
          eq(provider.name, input.model.provider),
        ),
      )
      .get();
    model = input.model.model;
    if (!named) {
      throw new AppError("UNKNOWN_PROVIDER", "runs:errors.providerGone", {
        params: { name: input.model.provider },
      });
    }
  } else {
    named = original.provider;
    model = original.model;
    if (!named) {
      throw new AppError("UNKNOWN_PROVIDER", "runs:errors.providerGone", {
        params: { name: original.model },
      });
    }
  }
  const preset = apiKeyPresetSchema.safeParse(named.preset);
  if (!preset.success || named.preset === "elevenlabs") {
    throw new AppError(
      "PROVIDER_NOT_API_KEY",
      "providers:errors.replaySubscription",
    );
  }
  return { named, model };
}

export function sameCalls(
  before: readonly ReplayToolCall[],
  after: readonly ReplayToolCall[],
): boolean | null {
  if (before.length === 0 && after.length === 0) return null;
  if (before.length !== after.length) return false;
  return before.every((call, index) => {
    const other = after[index];
    return (
      other !== undefined &&
      other.toolName === call.toolName &&
      isDeepEqualData(call.input, other.input)
    );
  });
}
