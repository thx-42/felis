import type { GoalDetail, GoalPart, GoalSummary } from "@felis/shared";

type StateOf = Pick<GoalSummary, "status" | "paused" | "asks">;

/** One word on where a goal stands, and the colour of its dot. */
export function goalState({ status, paused, asks }: StateOf) {
  if (status === "done") return { key: "done", dot: "" } as const;
  if (status === "refused") return { key: "refused", dot: "off" } as const;
  if (status === "stopped") return { key: "stopped", dot: "off" } as const;
  if (status === "proposed") return { key: "proposed", dot: "warn" } as const;
  if (status === "approval") return { key: "approval", dot: "warn" } as const;
  if (asks) return { key: "asks", dot: "warn" } as const;
  if (paused === "turns") return { key: "turns", dot: "warn" } as const;
  if (paused === "error") return { key: "error", dot: "err" } as const;
  if (paused === "human") return { key: "paused", dot: "off" } as const;
  if (status === "checking") return { key: "checking", dot: "busy" } as const;
  return { key: "working", dot: "busy" } as const;
}

export const isOver = (status: GoalPart["status"]) =>
  status === "done" || status === "refused" || status === "stopped";

/** Launched and not over: it can be paused, stopped and spoken to. */
export const isGoing = (status: GoalPart["status"]) =>
  !isOver(status) && status !== "approval" && status !== "proposed";

/** The goal itself, the first of its parts. */
export function rootPart(goal: GoalDetail): GoalPart {
  const [root] = goal.parts;
  if (!root) throw new Error("A goal always has its own part");
  return root;
}

/** The same few facts as a card of the board, from the whole goal. */
export function summaryOf(goal: GoalDetail): GoalSummary {
  const { status } = rootPart(goal);
  return {
    id: goal.id,
    status,
    paused: goal.paused,
    asks: goal.parts.some((part) => part.asks !== null),
    turnsUsed: goal.turnsUsed,
    maxTurns: goal.maxTurns,
    memberIds: [...new Set(goal.parts.map((part) => part.memberId))],
  };
}

/** What one agent of the team is doing. */
export function partState(part: GoalPart) {
  if (part.status === "done") return { key: "checked", dot: "" } as const;
  if (isOver(part.status)) return { key: "stopped", dot: "off" } as const;
  if (part.asks) return { key: "asks", dot: "warn" } as const;
  if (part.status === "review") return { key: "handed", dot: "busy" } as const;
  if (part.status === "waiting") return { key: "waits", dot: "off" } as const;
  return part.working
    ? ({ key: "working", dot: "busy" } as const)
    : ({ key: "next", dot: "off" } as const);
}
