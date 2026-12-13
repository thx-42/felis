import type { PermissionRequest, Verdict } from "./authorize.ts";

/**
 * Goals follow the chain (D-232): an agent sets one to itself or to an agent
 * under it. A part of a goal already launched starts at once; a new goal waits
 * for a human, unless one let this agent launch its own. To anyone else it
 * reaches, and to the chief of any group, it can only suggest one.
 */
export function goalVerdict(request: PermissionRequest): Verdict {
  const { action, actorMemberId, targetMemberId, planning } = request;
  if (planning === true) return "deny";
  const self = actorMemberId === targetMemberId;
  if (action === "goal.work") return self ? "allow" : "deny";
  if (action === "goal.propose") {
    const { reach, goal } = request;
    if (self) return "deny";
    const reached = !reach || reach.includes(targetMemberId);
    return reached || goal?.leads === true ? "allow" : "deny";
  }
  if (action !== "goal.set") return "deny";
  if (!self && !request.chain?.includes(actorMemberId)) return "deny";
  if (request.goal?.launched === true) return "allow";
  return request.powers?.launchGoals === true ? "allow" : "ask";
}
