import type { GoalDetail, SidebarMember } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { Markdown } from "../chat/markdown.tsx";
import { cn } from "../lib/cn.ts";
import { Faces } from "./goal-bits.tsx";
import type { GoalActionHook } from "./goal-queries.ts";

type Action = GoalActionHook;

/** What the agents settled together, and what still waits for one of them. */
export function GoalDeals({
  goal,
  members,
  action,
}: {
  goal: GoalDetail;
  members: readonly SidebarMember[];
  action: Action;
}) {
  const { t } = useTranslation("goals");
  const nameOf = (id: string) =>
    members.find((one) => one.id === id)?.displayName ?? "";
  if (goal.agreements.length === 0)
    return <p className="m-emp">{t("dealsEmpty")}</p>;
  return goal.agreements.map((deal) => {
    const missing = deal.parties.filter((one) => !one.accepted);
    const settled = deal.decided || missing.length === 0;
    const decidedBy = deal.decidedByMemberId ?? deal.byMemberId;
    return (
      <article key={deal.id} className={cn("m-gdl", settled && "m-agreed")}>
        <b className="[overflow-wrap:anywhere]">{deal.title}</b>
        <div className="mt-0.5 mb-[8px] text-ink-2">
          <Markdown text={deal.body} />
        </div>
        <div className="m-flx">
          <Faces
            ids={deal.parties.map((one) => one.memberId)}
            members={members}
            size={24}
          />
          <span className="m-gr">
            {deal.decided
              ? t("dealDecided", { name: nameOf(decidedBy) })
              : missing.length > 0
                ? t("dealWaits", {
                    names: missing
                      .map((one) => nameOf(one.memberId))
                      .join(", "),
                  })
                : t("dealDone")}
          </span>
          {!deal.decided && missing.length > 0 && goal.mayDecide ? (
            <button
              type="button"
              className="m-bt m-sm"
              disabled={action.isPending}
              onClick={() =>
                action.mutate({ kind: "decide", agreementId: deal.id })
              }
            >
              {t("dealDecide")}
            </button>
          ) : null}
        </div>
      </article>
    );
  });
}
