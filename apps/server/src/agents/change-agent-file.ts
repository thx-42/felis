import type { AgentFile } from "@felis/shared";
import { oneAtATime } from "../one-at-a-time.ts";
import { readAgentFile, writeAgentFile } from "./agent-store.ts";
import { keepInstructions } from "./instruction-versions.ts";

const inTurn = oneAtATime();

/** Holds an agent's file while `change` works on it. Never nest two of them. */
export const changingAgentFile = <T>(
  filePath: string,
  change: () => Promise<T>,
): Promise<T> => inTurn(filePath, change);

/**
 * Every change to an agent's file goes through here: it starts from what the
 * file says now, so two changes at once both stay.
 */
export function changeAgentFile(
  filePath: string,
  edit: (file: AgentFile) => AgentFile | Promise<AgentFile>,
): Promise<AgentFile> {
  return changingAgentFile(filePath, async () => {
    const current = await readAgentFile(filePath);
    const next = await edit(current);
    if (next === current) return next;
    if (next.body !== current.body) {
      await keepInstructions(filePath, current.body);
    }
    await writeAgentFile(filePath, next);
    return next;
  });
}
