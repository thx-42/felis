import type { Locale } from "@felis/shared";
import type { z } from "zod";
import type { ComputerAccess } from "../computers/access.ts";
import { translate } from "../i18n/i18n.ts";
import type { computerToolInputs } from "./computer-inputs.ts";
import { cut, plain, type ToolOutcome } from "./tool-outcome.ts";

type Inputs = typeof computerToolInputs;

const maxBytes = 1_000_000;
/** What one reading gives the model: it is sent again at every later step. */
const maxShown = 100_000;

/** The lines asked for, saying which ones they are. */
function range(
  content: string,
  input: { offset?: number | undefined; limit?: number | undefined },
  locale: Locale,
): string {
  if (input.offset === undefined && input.limit === undefined) return content;
  const lines = content.replace(/\n$/, "").split("\n");
  const first = input.offset ?? 1;
  const shown = lines.slice(
    first - 1,
    first - 1 + (input.limit ?? lines.length),
  );
  const note = translate(locale, "runs:tools.lineRange", {
    first,
    last: first + shown.length - 1,
    total: lines.length,
  });
  return `${note}\n${shown.join("\n")}`;
}

export async function runRead(
  access: ComputerAccess,
  agentId: string,
  input: z.infer<Inputs["read_file"]>,
  locale: Locale,
): Promise<ToolOutcome> {
  const read = await access.readFile(agentId, { path: input.path, maxBytes });
  const asked = range(read.content, input, locale);
  const content = asked.slice(0, maxShown);
  const notes = [
    asked.length > maxShown && translate(locale, "runs:tools.readCut"),
    read.truncated && translate(locale, "runs:tools.fileTruncated"),
  ].filter(Boolean);
  const note = notes.map((line) => `\n${line}`).join("");
  return {
    forModel: `${content}${note}`,
    display: cut(content, locale),
    exitCode: null,
    failed: false,
  };
}

/** Replaces an exact passage; refuses when it is absent or ambiguous. */
export async function runEdit(
  access: ComputerAccess,
  agentId: string,
  input: z.infer<Inputs["edit_file"]>,
  locale: Locale,
): Promise<ToolOutcome> {
  const { path, oldText, newText, replaceAll = false } = input;
  const read = await access.readFile(agentId, { path, maxBytes });
  // Writing back a cut or undecodable file would destroy the rest of it.
  if (read.truncated || read.content.includes("\uFFFD")) {
    return plain(
      translate(locale, "runs:tools.editUnreadable", { path }),
      true,
    );
  }
  const parts = read.content.split(oldText);
  const count = parts.length - 1;
  if (count === 0) {
    return plain(translate(locale, "runs:tools.editMissing", { path }), true);
  }
  if (count > 1 && !replaceAll) {
    const text = translate(locale, "runs:tools.editAmbiguous", { path, count });
    return plain(text, true);
  }
  await access.writeFile(agentId, { path, content: parts.join(newText) });
  return plain(translate(locale, "runs:tools.edited", { path, count }));
}
