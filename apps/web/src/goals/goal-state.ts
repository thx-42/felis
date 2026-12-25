import type { GoalDetail, GoalPart, GoalSummary } from "@felis/shared";

type StateOf = Pick<GoalSummary, "status" | "paused" | "asks">;

/** One word on where a goal stands, and how loud it is. */
export function goalState({ status, paused, asks }: StateOf) {
  if (status === "done") return { key: "done", tone: "good" } as const;
  if (status === "refused") return { key: "refused", tone: "plain" } as const;
  if (status === "stopped") return { key: "stopped", tone: "plain" } as const;
  if (status === "proposed")
    return { key: "proposed", tone: "accent" } as const;
  if (status === "approval") return { key: "approval", tone: "ask" } as const;
  if (asks) return { key: "asks", tone: "ask" } as const;
  if (paused === "turns") return { key: "turns", tone: "ask" } as const;
  if (paused === "error") return { key: "error", tone: "ask" } as const;
  if (paused === "human") return { key: "paused", tone: "plain" } as const;
  if (status === "checking")
    return { key: "checking", tone: "accent" } as const;
  return { key: "working", tone: "accent" } as const;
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

type PartKey =
  | "checked"
  | "stopped"
  | "asks"
  | "handed"
  | "waits"
  | "working"
  | "next";

/** What one agent of the team is doing, and the class that colours it. */
export function partState(part: GoalPart): {
  key: PartKey;
  look: string;
} {
  if (part.status === "done") return { key: "checked", look: "m-checked" };
  if (isOver(part.status)) return { key: "stopped", look: "" };
  if (part.asks) return { key: "asks", look: "m-asks" };
  if (part.status === "review") return { key: "handed", look: "m-work" };
  if (part.status === "waiting") return { key: "waits", look: "" };
  return part.working
    ? { key: "working", look: "m-work" }
    : { key: "next", look: "" };
}
