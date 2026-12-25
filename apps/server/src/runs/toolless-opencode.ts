import type { RunUsage } from "@felis/shared";
import { AppError } from "../errors.ts";
import { opencodeOf } from "../providers/opencode/cli.ts";
import { runOpencodeTurn } from "../providers/opencode/turn.ts";
import { recordProviderUsage } from "../providers/token-cap.ts";
import { opencodeFailure } from "./opencode-run.ts";
import type { Asker } from "./toolless.ts";
import { answerFormat, jsonIn } from "./toolless-api-key.ts";

/** A question to a free model, without any tool, answered by some JSON. */
export async function withOpencode(asker: Asker): Promise<unknown> {
  const { deps, signal, timeZone, locale } = asker;
  if (!deps.dataDir) {
    throw new AppError("NO_OPENCODE", "runs:errors.noOpencode");
  }
  const cli = opencodeOf(deps.dataDir);
  let said = "";
  let usage: RunUsage | undefined;
  try {
    usage = await runOpencodeTurn({
      cli,
      model: asker.model,
      instructions: `${asker.instructions}\n\n${answerFormat(asker)}`,
      text: asker.message,
      signal,
      onText: (delta) => {
        said += delta;
      },
    });
  } catch (error) {
    signal.throwIfAborted();
    throw opencodeFailure(error, timeZone, locale);
  } finally {
    recordProviderUsage(
      deps.db,
      { id: asker.named.id, model: asker.model },
      usage,
    );
  }
  signal.throwIfAborted();
  const answer = jsonIn(said);
  if (answer === undefined) {
    throw new AppError("OPENCODE_TURN_FAILED", "runs:errors.emptyAnswer");
  }
  return answer;
}
