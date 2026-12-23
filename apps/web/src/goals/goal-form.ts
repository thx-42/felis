import { defaultGoalTurns, type FixedEffort } from "@felis/shared";
import { assigneeOf } from "./goal-people.tsx";

export type GoalForm = {
  title: string;
  objective: string;
  criteria: { key: string; text: string }[];
  maxTurns: number;
  /** Null: each agent keeps its own. */
  effort: FixedEffort | null;
  /** `member:<id>` or `group:<id>`; empty when nobody is chosen. */
  inCharge: string;
};

let keys = 0;
export const criterion = (text = "") => ({ key: `c${++keys}`, text });

export const turnChoices = [10, 20, defaultGoalTurns, 100];

/** The first line of what is wanted, cut at a word when it is long. */
export function titleFrom(objective: string): string {
  const [line = ""] = objective.trim().split("\n");
  if (line.length <= 80) return line.trim();
  const cut = line.slice(0, 79);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), 40)).trim()}…`;
}

/** What the form sends, or undefined while something is missing. */
export function goalBody(form: GoalForm) {
  const criteria = form.criteria.map((one) => one.text.trim()).filter(Boolean);
  const assignee = assigneeOf(form.inCharge);
  const objective = form.objective.trim();
  const title = form.title.trim() || titleFrom(objective);
  const turns = Number.isInteger(form.maxTurns) && form.maxTurns >= 1;
  if (!title || !objective || criteria.length === 0 || !assignee || !turns) {
    return undefined;
  }
  return {
    title,
    objective,
    criteria,
    assignee,
    maxTurns: Math.min(form.maxTurns, 500),
    effort: form.effort,
  };
}
