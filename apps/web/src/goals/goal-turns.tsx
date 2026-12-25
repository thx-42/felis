import type { GoalDetail } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { goalState, rootPart, summaryOf } from "./goal-state.ts";

/** One mark a turn, up to what a line can show. */
const shownTurns = 60;

/** The turns of a goal as a strip: those taken, the one going on, those left. */
export function TurnsStrip({ goal }: { goal: GoalDetail }) {
  const { t } = useTranslation("goals");
  const { turnsUsed: used, maxTurns: max } = goal;
  const cells = Math.min(max, shownTurns);
  const taken = Math.round((used / max) * cells);
  const { key } = goalState(summaryOf(goal));
  const going = key === "working" || key === "checking";
  return (
    <div>
      <div className="m-tml">
        <b>
          {key === "approval" && goal.mayManage
            ? t("state.approvalMine")
            : t(`state.${key}`)}
        </b>
        <span>{t("turnsOf", { used, max, count: used })}</span>
      </div>
      <div
        className="m-turns"
        role="img"
        aria-label={`${rootPart(goal).title} : ${t("turns", { used, max })}`}
      >
        {Array.from({ length: cells }, (_, index) => (
          <i
            // biome-ignore lint/suspicious/noArrayIndexKey: identical marks, never reordered
            key={index}
            className={cn(
              index < taken && "m-f",
              going && index === taken && "m-now",
            )}
          />
        ))}
      </div>
    </div>
  );
}
