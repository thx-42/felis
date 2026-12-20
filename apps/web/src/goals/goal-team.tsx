import type {
  GoalDetail,
  GoalPart,
  OrgGroup,
  SidebarMember,
} from "@felis/shared";
import { useTranslation } from "react-i18next";
import { MemberAvatar } from "../avatar/member-avatar.tsx";
import { Markdown } from "../chat/markdown.tsx";
import { cn } from "../lib/cn.ts";
import { Criteria } from "./goal-bits.tsx";
import { isGoing, partState, rootPart } from "./goal-state.ts";

/** How far under the goal a part is, to shift it on the page. */
function depthOf(goal: GoalDetail, part: GoalPart): number {
  const parent = goal.parts.find((one) => one.id === part.parentId);
  return parent ? depthOf(goal, parent) + 1 : 0;
}

/** Each part under the one that gave it. */
function ordered(goal: GoalDetail, parentId: string): GoalPart[] {
  return goal.parts
    .filter((one) => one.parentId === parentId)
    .flatMap((one) => [one, ...ordered(goal, one.id)]);
}

function Part({
  part,
  depth,
  member,
}: {
  part: GoalPart;
  depth: number;
  member: SidebarMember | undefined;
}) {
  const { t } = useTranslation("goals");
  const state = partState(part);
  return (
    <li
      className="flex flex-col gap-1.5 py-1 pl-3.5"
      style={{ marginLeft: `${(depth - 1) * 16 + 10}px` }}
    >
      <span className="flex items-center gap-2 text-sm font-semibold">
        <MemberAvatar member={member} size={22} />
        <span className="truncate">{member?.displayName}</span>
      </span>
      <p className="text-sm [overflow-wrap:anywhere]">{part.title}</p>
      <span className="t2 inline-flex items-center gap-1.5 text-[13px]">
        <span className={cn("dot", state.dot)} aria-hidden="true" />
        {t(`part.${state.key}`)}
      </span>
      <details className="text-[13px]">
        <summary className="t3 cursor-pointer">{t("part.more")}</summary>
        <p className="t2 mt-1.5 whitespace-pre-wrap [overflow-wrap:anywhere]">
          {part.objective}
        </p>
        <Criteria list={part.criteria} />
        {part.report === null ? null : (
          <div className="mt-2">
            <span className="label">{t("report")}</span>
            <Markdown text={part.report} />
          </div>
        )}
      </details>
    </li>
  );
}

/** Who is on the goal, what each one took, and where they are. */
export function GoalTeam({
  goal,
  members,
  groups,
  showTitle = true,
}: {
  goal: GoalDetail;
  members: readonly SidebarMember[];
  groups: readonly OrgGroup[];
  /** The ended goal's page already names its column. */
  showTitle?: boolean;
}) {
  const { t } = useTranslation("goals");
  const root = rootPart(goal);
  const chief = members.find((one) => one.id === root.memberId);
  const group = groups.find((one) => one.id === goal.groupId);
  const parts = ordered(goal, root.id);
  const state = partState(root);
  return (
    <div className="flex flex-col gap-3.5">
      {showTitle ? <h2 className="h2">{group?.name ?? t("team")}</h2> : null}
      <div className="flex flex-col gap-1.5">
        <span className="flex items-center gap-2 text-sm font-semibold">
          <MemberAvatar member={chief} size={22} />
          {chief?.displayName}
          {parts.length > 0 ? (
            <span className="t3 text-[13px] font-normal">{t("leads")}</span>
          ) : null}
        </span>
        {isGoing(root.status) ? (
          <span className="t2 inline-flex items-center gap-1.5 text-[13px]">
            <span className={cn("dot", state.dot)} aria-hidden="true" />
            {t(`part.${state.key}`)}
          </span>
        ) : null}
      </div>
      {parts.length === 0 ? null : (
        <ul className="m-0 flex list-none flex-col gap-3 p-0">
          {parts.map((part) => (
            <Part
              key={part.id}
              part={part}
              depth={depthOf(goal, part)}
              member={members.find((one) => one.id === part.memberId)}
            />
          ))}
        </ul>
      )}
    </div>
  );
}
