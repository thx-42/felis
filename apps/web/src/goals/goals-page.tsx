import type { GoalListItem, SidebarMember } from "@felis/shared";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { stillHere } from "../app-views/present.ts";
import { useSidebar } from "../app-views/queries.ts";
import { TasksBar } from "../board/tasks-bar.tsx";
import { MentionsProvider } from "../chat/mentions.tsx";
import { useOrg } from "../org/org-queries.ts";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";
import { PlusIcon } from "../ui/plus-icon.tsx";
import { Faces } from "./goal-bits.tsx";
import { NewGoalDialog } from "./goal-dialogs.tsx";
import { EndedLine, GoalLine } from "./goal-line.tsx";
import { GoalNeed } from "./goal-need.tsx";
import { useGoals } from "./goal-queries.ts";
import { isOver } from "./goal-state.ts";

type ListProps = {
  workspaceId: string;
  goals: readonly GoalListItem[];
  members: readonly SidebarMember[];
};

function Section({
  title,
  count,
  children,
}: {
  title: string;
  count: number;
  children: ReactNode;
}) {
  if (count === 0) return null;
  return (
    <section aria-label={title}>
      <h2 className="mb-2.5 flex items-baseline gap-2 text-sm font-semibold">
        {title}
        <span className="t3 num font-medium">{count}</span>
      </h2>
      {children}
    </section>
  );
}

const lines =
  "card m-0 list-none overflow-hidden p-0 [&>li+li]:border-t [&>li+li]:border-line";

/** Those that wait for the reader first, then those going on, then the rest. */
function Lists({ workspaceId, goals, members }: ListProps) {
  const { t } = useTranslation("goals");
  const needs = goals.filter((one) => one.needsYou);
  const going = goals.filter((one) => !one.needsYou && !isOver(one.status));
  const ended = goals.filter((one) => isOver(one.status));
  const common = { workspaceId, members };
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-7 overflow-y-auto px-4 py-5 md:px-7 md:py-6">
      <Section title={t("sections.needs")} count={needs.length}>
        <ul className="m-0 grid list-none gap-3.5 p-0 [grid-template-columns:repeat(auto-fit,minmax(min(100%,360px),1fr))]">
          {needs.map((goal) => (
            <GoalNeed key={goal.id} goal={goal} {...common} />
          ))}
        </ul>
      </Section>
      <Section title={t("sections.going")} count={going.length}>
        <ul className={lines}>
          {going.map((goal) => (
            <GoalLine key={goal.id} goal={goal} {...common} />
          ))}
        </ul>
      </Section>
      <Section title={t("sections.ended")} count={ended.length}>
        <ul className={lines}>
          {ended.map((goal) => (
            <EndedLine key={goal.id} goal={goal} {...common} />
          ))}
        </ul>
      </Section>
    </div>
  );
}

function Nothing({
  members,
  onNew,
}: {
  members: readonly SidebarMember[];
  onNew: () => void;
}) {
  const { t } = useTranslation("goals");
  const agents = stillHere(members).filter(
    (one) => one.kind === "agent" && !one.nascent,
  );
  return (
    <div className="relative grid min-h-0 flex-1 place-content-center justify-items-center gap-3.5 overflow-hidden p-8 text-center">
      <span className="fade fade-down long o-15 [--fade:var(--accent)]" />
      <span className="relative">
        <Faces
          ids={agents.slice(0, 4).map((one) => one.id)}
          members={members}
          size={48}
        />
      </span>
      <h2 className="h1 relative text-[22px]">{t("empty.title")}</h2>
      <p className="t2 relative max-w-[44ch] text-sm">{t("empty.text")}</p>
      <Button variant="accent" className="relative" onClick={onNew}>
        <PlusIcon />
        {t("new")}
      </Button>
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
  const open = () => setMaking(true);
  return (
    <MentionsProvider value={{ members, workspaceId, groups }}>
      <div className="flex min-h-0 flex-1 flex-col">
        <TasksBar workspaceId={workspaceId} view="goals">
          <Button variant="accent" size="sm" className="ml-auto" onClick={open}>
            <PlusIcon />
            {t("new")}
          </Button>
        </TasksBar>
        {data === undefined ? (
          <p role={error ? "alert" : undefined} className="t3 p-7 text-[13px]">
            {error ? errorText(error) : t("common:loading")}
          </p>
        ) : data.goals.length === 0 ? (
          <Nothing members={members} onNew={open} />
        ) : (
          <Lists
            workspaceId={workspaceId}
            goals={data.goals}
            members={members}
          />
        )}
        {making ? (
          <NewGoalDialog
            workspaceId={workspaceId}
            onClose={() => setMaking(false)}
          />
        ) : null}
      </div>
    </MentionsProvider>
  );
}
