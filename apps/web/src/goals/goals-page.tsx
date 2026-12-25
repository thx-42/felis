import type { GoalListItem, SidebarMember } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { stillHere } from "../app-views/present.ts";
import { useSidebar } from "../app-views/queries.ts";
import { TasksFrame } from "../board/tasks-frame.tsx";
import { MentionsProvider } from "../chat/mentions.tsx";
import { useDesktop } from "../kit/device.ts";
import { Icon } from "../kit/icon.tsx";
import { useOrg } from "../org/org-queries.ts";
import { errorText } from "../settings/errors.ts";
import { Faces } from "./goal-bits.tsx";
import { NewGoalDialog } from "./goal-dialogs.tsx";
import { GoalPan } from "./goal-pan.tsx";
import { useGoals } from "./goal-queries.ts";
import { isOver } from "./goal-state.ts";

type ListProps = {
  workspaceId: string;
  goals: readonly GoalListItem[];
  members: readonly SidebarMember[];
};

function Section({
  title,
  counted = false,
  goals,
  ...props
}: ListProps & { title: string; counted?: boolean }) {
  if (goals.length === 0) return null;
  return (
    <section aria-label={title}>
      <h2 className="m-sec">
        {title}
        {counted ? `, ${goals.length}` : ""}
      </h2>
      <ul className="m-0 list-none p-0">
        {goals.map((goal) => (
          <GoalPan key={goal.id} goal={goal} {...props} />
        ))}
      </ul>
    </section>
  );
}

/** Those that wait for the reader first, then those going on, then the rest. */
function Lists({ goals, ...props }: ListProps) {
  const { t } = useTranslation("goals");
  const desktop = useDesktop();
  const needs = (
    <Section
      counted
      title={t("sections.needs")}
      goals={goals.filter((one) => one.needsYou)}
      {...props}
    />
  );
  const others = (
    <>
      <Section
        title={t("sections.going")}
        goals={goals.filter((one) => !one.needsYou && !isOver(one.status))}
        {...props}
      />
      <Section
        title={t("sections.ended")}
        goals={goals.filter((one) => isOver(one.status))}
        {...props}
      />
    </>
  );
  // Two columns once there is something for both: never an empty half.
  return desktop && goals.some((one) => one.needsYou) ? (
    <div className="m-cols">
      <div>{needs}</div>
      <div>{others}</div>
    </div>
  ) : (
    <div>
      {needs}
      {others}
    </div>
  );
}

function Nothing({ members }: { members: readonly SidebarMember[] }) {
  const { t } = useTranslation("goals");
  const agents = stillHere(members).filter(
    (one) => one.kind === "agent" && !one.nascent,
  );
  return (
    <div className="grid justify-items-center gap-[13px] py-[55px] text-center">
      <Faces
        ids={agents.slice(0, 4).map((one) => one.id)}
        members={members}
        size={52}
      />
      <h2 className="text-[22px]">{t("empty.title")}</h2>
      <p className="max-w-[44ch] text-ink-2">{t("empty.text")}</p>
    </div>
  );
}

/** Every goal of the workspace, and the way to give a new one (D-233). */
export function GoalsPage({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation(["goals", "common"]);
  const [making, setMaking] = useState(false);
  const { data, error } = useGoals(workspaceId);
  const members = useSidebar(workspaceId).data?.members ?? [];
  const groups = useOrg(workspaceId).data?.groups;
  return (
    <MentionsProvider value={{ members, workspaceId, groups }}>
      <TasksFrame
        workspaceId={workspaceId}
        view="goals"
        action={
          <button
            type="button"
            className="m-bt m-go m-sm"
            onClick={() => setMaking(true)}
          >
            {t("new")}
          </button>
        }
      >
        <button
          type="button"
          className="m-search m-gnew"
          onClick={() => setMaking(true)}
        >
          <Icon name="flag" />
          {t("form.wanted")}
        </button>
        {data === undefined ? (
          <p role={error ? "alert" : undefined} className="m-emp">
            {error ? errorText(error) : t("common:loading")}
          </p>
        ) : data.goals.length === 0 ? (
          <Nothing members={members} />
        ) : (
          <Lists
            workspaceId={workspaceId}
            goals={data.goals}
            members={members}
          />
        )}
      </TasksFrame>
      {making ? (
        <NewGoalDialog
          workspaceId={workspaceId}
          onClose={() => setMaking(false)}
        />
      ) : null}
    </MentionsProvider>
  );
}
