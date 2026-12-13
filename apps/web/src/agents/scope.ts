import type { AgentSummary } from "@felis/shared";

/** What the list shows: everyone, the personal agents, or one workspace's. */
export type Scope = "all" | "personal" | { workspaceId: string };

export function inScope(agent: AgentSummary, scope: Scope): boolean {
  if (scope === "all") return true;
  if (scope === "personal") return agent.personal === true;
  return agent.personal !== true && agent.workspaceId === scope.workspaceId;
}

export function sameScope(a: Scope, b: Scope): boolean {
  if (typeof a === "string" || typeof b === "string") return a === b;
  return a.workspaceId === b.workspaceId;
}

/** The workspace a new agent goes to: the chosen one, or the only one. */
export function workspaceFor(
  scope: Scope,
  workspaces: readonly { id: string }[],
): string | undefined {
  if (typeof scope !== "string") return scope.workspaceId;
  return workspaces.length === 1 ? workspaces[0]?.id : undefined;
}
