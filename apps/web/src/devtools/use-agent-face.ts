import { useAgents } from "../agents/queries.ts";
import type { Faced } from "../shell/faces.tsx";

/** The agent behind a trace's handle, with the face and name people know. */
export function useAgentFace(agent: string): Faced {
  const handle = agent.replace(/^@/, "");
  const known = useAgents().data?.agents.find((one) => one.handle === handle);
  return known === undefined
    ? { handle, name: handle }
    : { handle, name: known.name, appearance: known.appearance };
}
