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
  if (goal.agreements.length === 0)
    return <p className="m-emp">{t("dealsEmpty")}</p>;
  return goal.agreements.map((deal) => {
    const missing = deal.parties.filter((one) => !one.accepted);
    return (
      <article
        key={deal.id}
        className={cn("m-gdl", missing.length === 0 && "m-agreed")}
      >
        <b className="[overflow-wrap:anywhere]">{deal.title}</b>
        <div className="mt-0.5 mb-2.5 text-ink-2">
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
              ? t("dealDecided", { name: nameOf(deal.byMemberId) })
              : missing.length > 0
                ? t("dealWaits", {
                    names: missing
                      .map((one) => nameOf(one.memberId))
                      .join(", "),
                  })
                : t("dealDone")}
          </span>
        </div>
      </article>
    );
  });
}
