import type { GoalDetail, OrgGroup, SidebarMember } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { Select } from "../ui/select.tsx";
import { assigneeOf, inChargeOptions } from "./goal-fields.tsx";
import type { useGoalAction } from "./goal-queries.ts";
import { isGoing, isOver, rootPart } from "./goal-state.ts";

/** Each deleted agent that still had a part, and who takes it over (D-240). */
export function GoneAgents({
  goal,
  members,
  groups,
  action,
}: {
  goal: GoalDetail;
  members: readonly SidebarMember[];
  groups: readonly OrgGroup[];
  action: ReturnType<typeof useGoalAction>;
}) {
  const { t } = useTranslation("goals");
  if (!goal.mayManage || !isGoing(rootPart(goal).status)) return null;
  const gone = members.filter(
    (one) =>
      one.retired &&
      goal.parts.some(
        (part) => part.memberId === one.id && !isOver(part.status),
      ),
  );
  return gone.map((one) => (
    <div
      key={one.id}
      className="flex flex-none flex-wrap items-center gap-x-4 gap-y-2 border-b border-line px-5 py-2.5 text-sm"
    >
      <p>{t("goneAgent", { name: one.displayName })}</p>
      <Select
        className="w-64"
        label={t("givenTo")}
        placeholder={t("form.choose")}
        value=""
        disabled={action.isPending}
        options={inChargeOptions(members, groups)}
        onChange={(id) => {
          const assignee = assigneeOf(id);
          if (assignee) {
            action.mutate({
              kind: "handOver",
              body: { from: one.id, assignee },
            });
          }
        }}
      />
    </div>
  ));
}
