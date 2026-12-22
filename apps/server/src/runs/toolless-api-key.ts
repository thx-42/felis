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
function answerFormat({ schema, locale }: Asker): string {
  return translate(locale, "runs:model.jsonAnswer", {
    schema: JSON.stringify(z.toJSONSchema(schema)),
  });
}

function refusesTemperature(error: unknown): boolean {
  return (
    APICallError.isInstance(error) &&
    error.statusCode === 400 &&
    /temperature/iu.test(`${error.message} ${error.responseBody ?? ""}`)
  );
}

export async function withApiKey(asker: Asker): Promise<unknown> {
  if (asker.temperature === undefined) return askApiKey(asker, undefined);
  try {
    return await askApiKey(asker, asker.temperature);
  } catch (error) {
    // Some models only run at their own temperature: ask once more without one.
    if (!refusesTemperature(error)) throw error;
    return askApiKey(asker, undefined);
  }
}

async function askApiKey(
  asker: Asker,
  temperature: number | undefined,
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
    });
    recordProviderUsage(deps.db, asker.named.id, result.totalUsage);
    return result.output;
  } catch (error) {
    if (!NoObjectGeneratedError.isInstance(error)) throw error;
    // A refused answer was paid for all the same: the cap counts it.
    recordProviderUsage(deps.db, asker.named.id, error.usage);
    const answer = asker.lenient ? jsonIn(error.text) : undefined;
    if (answer === undefined) throw error;
    return answer;
  }
}

/** The JSON object written in a model's answer, fenced or not. */
function jsonIn(text: string | undefined): unknown {
  const body = text?.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
  if (!body) return undefined;
  try {
    return JSON.parse(body);
  } catch {
    return undefined;
  }
}
