import { apiKeyPresetSchema } from "@felis/shared";
import { APICallError, generateText, NoObjectGeneratedError, Output } from "ai";
import { z } from "zod";
import { translate } from "../i18n/i18n.ts";
import { apiKeyRefOf, conversationHeaders } from "../providers/presets.ts";
import { recordProviderUsage } from "../providers/token-cap.ts";
import type { Asker } from "./toolless.ts";

/**
 * An OpenAI-compatible endpoint is only asked for "some JSON": the schema is
 * not sent with the request, so the model reads it in its instructions.
 */
export function answerFormat({
  schema,
  locale,
}: Pick<Asker, "schema" | "locale">): string {
  return translate(locale, "runs:model.jsonAnswer", {
    schema: JSON.stringify(z.toJSONSchema(schema)),
  });
}

function refuses(error: unknown, setting: RegExp): boolean {
  return (
    APICallError.isInstance(error) &&
    error.statusCode === 400 &&
    setting.test(`${error.message} ${error.responseBody ?? ""}`)
  );
}

/** What a request may ask of a model, each dropped when the model refuses it. */
type Settings = { temperature?: number | undefined; quick: boolean };

export async function withApiKey(asker: Asker): Promise<unknown> {
  const settings: Settings = {
    temperature: asker.temperature,
    quick: asker.quick ?? false,
  };
  for (;;) {
    try {
      return await askApiKey(asker, settings);
    } catch (error) {
      // Some models only run at their own temperature, or cannot stop reasoning.
      if (
        settings.temperature !== undefined &&
        refuses(error, /temperature/iu)
      ) {
        settings.temperature = undefined;
      } else if (settings.quick && refuses(error, /reasoning|effort/iu)) {
        settings.quick = false;
      } else throw error;
    }
  }
}

/** Filling a form from a text needs no reasoning, which is slow and paid. */
const noReasoning = {
  openaiCompatible: { reasoningEffort: "none" },
  openai: { reasoningEffort: "none" },
};

async function askApiKey(
  asker: Asker,
  { temperature, quick }: Settings,
): Promise<unknown> {
  const { deps, source } = asker;
  const preset = apiKeyPresetSchema.parse(source.preset);
  try {
    const result = await generateText({
      model: deps.modelFactory({
        providerName: source.name,
        baseUrl: source.baseUrl,
        apiKey: deps.vault.resolve(source.workspaceId, apiKeyRefOf(source)),
        modelId: asker.model,
        preset,
        // No thread here: the agent is the stable session OpenCode Go asks for.
        headers: conversationHeaders(preset, asker.agentMemberId),
      }),
      instructions: `${asker.instructions}\n\n${answerFormat(asker)}`,
      messages: [{ role: "user", content: asker.message }],
      output: Output.object({ schema: asker.schema }),
      abortSignal: asker.signal,
      ...(temperature === undefined ? {} : { temperature }),
      ...(quick ? { providerOptions: noReasoning } : {}),
      // Two waits of a minute asked by the provider would outlast the signal.
      ...(asker.quick ? { maxRetries: 1 } : {}),
    });
    recordProviderUsage(
      deps.db,
      { id: asker.named.id, model: asker.model },
      result.totalUsage,
    );
    return result.output;
  } catch (error) {
    if (!NoObjectGeneratedError.isInstance(error)) throw error;
    // A refused answer was paid for all the same: the cap counts it.
    recordProviderUsage(
      deps.db,
      { id: asker.named.id, model: asker.model },
      error.usage,
    );
    const answer = asker.lenient ? jsonIn(error.text) : undefined;
    if (answer === undefined) throw error;
    return answer;
  }
}

/** The JSON object written in a model's answer, fenced or not. */
export function jsonIn(text: string | undefined): unknown {
  const body = text?.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
  if (!body) return undefined;
  try {
    return JSON.parse(body);
  } catch {
    return undefined;
  }
}
