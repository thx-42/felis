import type { Locale } from "@felis/shared";
import type { ComputerAccess } from "../computers/access.ts";
import { translate } from "../i18n/i18n.ts";
import { runLsp, runPython } from "./code-tools.ts";
import {
  type ComputerToolName,
  computerToolInputs,
} from "./computer-inputs.ts";
import { runEdit, runRead } from "./file-tools.ts";
import { screenRunners } from "./screen-tools.ts";
import { plain, runCommand, type ToolOutcome } from "./tool-outcome.ts";

export * from "./computer-inputs.ts";
export { cut, type ToolOutcome } from "./tool-outcome.ts";

type Call = { toolName: ComputerToolName; input: unknown };

type Runner = (
  access: ComputerAccess,
  agentId: string,
  input: unknown,
  locale: Locale,
) => Promise<ToolOutcome>;

const runners: Record<ComputerToolName, Runner> = {
  ...screenRunners,
  bash: (access, agentId, raw, locale) => {
    const input = computerToolInputs.bash.parse(raw);
    const timeoutMs = (input.timeoutSeconds ?? 120) * 1000;
    const command = { command: input.command, cwd: input.cwd, timeoutMs };
    return runCommand(access, agentId, command, locale);
  },
  read_file: (access, agentId, raw, locale) =>
    runRead(access, agentId, computerToolInputs.read_file.parse(raw), locale),
  write_file: async (access, agentId, raw, locale) => {
    const input = computerToolInputs.write_file.parse(raw);
    const written = await access.writeFile(agentId, input);
    return plain(
      translate(locale, "runs:tools.bytesWritten", {
        bytes: written.bytes,
        path: input.path,
      }),
    );
  },
  edit_file: (access, agentId, raw, locale) =>
    runEdit(access, agentId, computerToolInputs.edit_file.parse(raw), locale),
  python: (access, agentId, raw, locale) =>
    runPython(access, agentId, computerToolInputs.python.parse(raw), locale),
  lsp: (access, agentId, raw, locale) =>
    runLsp(access, agentId, computerToolInputs.lsp.parse(raw), locale),
};

/** Runs an allowed call. Throws when the computer cannot be reached. */
export async function runComputerTool(
  access: ComputerAccess,
  agentId: string,
  call: Call,
  locale: Locale,
): Promise<ToolOutcome> {
  return runners[call.toolName](access, agentId, call.input, locale);
}
