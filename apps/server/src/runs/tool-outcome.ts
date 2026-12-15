import type { Locale } from "@felis/shared";
import type { ComputerAccess } from "../computers/access.ts";
import { translate } from "../i18n/i18n.ts";

export type ToolOutcome = {
  /** What goes back to the model. */
  forModel: string;
  /** What a human sees when the line is unfolded. */
  display: string;
  exitCode: number | null;
  failed: boolean;
  /** What the call shows the model: a picture of its screen. */
  images?: { mimeType: string; data: string }[] | undefined;
};

const shown = 8000;

export function cut(text: string, locale: Locale): string {
  return text.length > shown
    ? `${text.slice(0, shown)}\n${translate(locale, "runs:tools.truncated")}`
    : text;
}

/** Runs a command and reads its end the way every tool reports one. */
export async function runCommand(
  access: ComputerAccess,
  agentId: string,
  input: Parameters<ComputerAccess["exec"]>[1],
  locale: Locale,
): Promise<ToolOutcome> {
  const result = await access.exec(agentId, input);
  const output = [result.stdout, result.stderr].filter(Boolean).join("\n");
  const notes = [
    result.truncated ? translate(locale, "runs:tools.outputCut") : "",
    result.timedOut ? translate(locale, "runs:tools.timedOut") : "",
  ].filter(Boolean);
  const forModel = [
    translate(locale, "runs:tools.exitCode", { code: result.exitCode }),
    ...notes,
    result.stdout && `stdout:\n${result.stdout}`,
    result.stderr && `stderr:\n${result.stderr}`,
  ]
    .filter(Boolean)
    .join("\n");
  return {
    forModel,
    display: cut([output, ...notes].filter(Boolean).join("\n"), locale),
    exitCode: result.exitCode,
    failed: result.exitCode !== 0,
  };
}

/** A result that reads the same for the model and the human. */
export function plain(text: string, failed = false): ToolOutcome {
  return { forModel: text, display: text, exitCode: null, failed };
}
