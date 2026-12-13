import type { GoalDetail, SidebarMember } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { Markdown } from "../chat/markdown.tsx";
import { cn } from "../lib/cn.ts";
import { Faces } from "./goal-bits.tsx";

/** What the agents settled together, and what still waits for one of them. */
export function GoalDeals({
  goal,
  members,
}: {
  goal: GoalDetail;
  members: readonly SidebarMember[];
}) {
  const { t } = useTranslation("goals");
  const nameOf = (id: string) =>
    members.find((one) => one.id === id)?.displayName ?? "";
  return (
    <div className="flex flex-col gap-3">
      <h2 className="h2">{t("deals")}</h2>
      {goal.agreements.length === 0 ? (
        <p className="t3 text-[13px]">{t("dealsEmpty")}</p>
      ) : null}
      {goal.agreements.map((deal) => {
        const missing = deal.parties.filter((one) => !one.accepted);
        return (
          <article
            key={deal.id}
            className={cn(
              "card flex flex-col gap-2 rounded-md p-3.5",
              missing.length > 0 && "border-dashed border-line-2",
            )}
          >
            <header className="flex flex-wrap items-center gap-2">
              <h3 className="min-w-0 flex-1 text-sm font-semibold [overflow-wrap:anywhere]">
                {deal.title}
              </h3>
              <span className="t2 inline-flex items-center gap-1.5 text-[13px]">
                {missing.length > 0 ? (
                  <>
                    <span className="dot warn" aria-hidden="true" />
                    {t("dealWaits", {
                      names: missing
                        .map((one) => nameOf(one.memberId))
                        .join(", "),
                    })}
                  </>
                ) : (
                  <>
                    <Faces
                      ids={deal.parties.map((one) => one.memberId)}
                      members={members}
                      size={18}
                    />
                    {deal.decided
                      ? t("dealDecided", { name: nameOf(deal.byMemberId) })
                      : t("dealDone")}
                  </>
                )}
              </span>
            </header>
            <Markdown text={deal.body} />
          </article>
        );
      })}
    </div>
  );
}
