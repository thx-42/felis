import type { Project } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { useSidebar } from "../app-views/queries.ts";
import { cn } from "../lib/cn.ts";
import { useMachineNames } from "../projects/machine-name.ts";
import { CrewCard, FortnightCards } from "../projects/overview/bars-cards.tsx";
import { CalendarCard } from "../projects/overview/calendar-card.tsx";
import { MachineSection } from "../projects/overview/machine-section.tsx";
import { ProjectActions } from "../projects/overview/project-actions.tsx";
import { dotClass, SizeLine } from "../projects/project-card.tsx";
import { useMachines, useProjectActivity } from "../projects/queries.ts";
import { errorText } from "../settings/errors.ts";
import { DitherDefs } from "../ui/dither.tsx";
import { SessionRow } from "./session-inbox.tsx";
import { useProjectSessions } from "./sessions-queries.ts";
import { SetupBanner } from "./setup-banner.tsx";
import type { CodeNav } from "./target.ts";

function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-[17px] font-semibold">{title}</h2>
      {children}
    </section>
  );
}

/** A project opened from the list: its state, its machine, its activity, its sessions. */
export function ProjectOverview({
  workspaceId,
  project,
  nav,
}: {
  workspaceId: string;
  project: Project;
  nav: CodeNav;
}) {
  const { t } = useTranslation("projects");
  const machines = useMachines().data ?? [];
  const machineNames = useMachineNames();
  const sessions = useProjectSessions(workspaceId, project.id).data ?? [];
  const activity = useProjectActivity(workspaceId, project.id);
  const members = useSidebar(workspaceId).data?.members ?? [];
  const names = (memberId: string) =>
    members.find((member) => member.id === memberId)?.displayName ?? "?";
  return (
    <main className="flex h-full min-w-0 flex-col gap-7 overflow-auto px-6 py-6">
      <DitherDefs />
      <SetupBanner workspaceId={workspaceId} project={project} />
      <header className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-3.5">
          <h1 className="h1 min-w-0 truncate">{project.name}</h1>
          <span className="inline-flex h-[30px] items-center gap-2 rounded-full border border-line-2 px-3 text-sm font-medium">
            <span className={cn("dot", dotClass[project.state])} />
            {t(`state.${project.state}`)}
          </span>
          <ProjectActions
            workspaceId={workspaceId}
            project={project}
            nav={nav}
          />
        </div>
        <p className="mono t3 text-[12.5px]">
          {machineNames.line(
            machines.find((machine) => machine.id === project.machineId),
          )}{" "}
          · {t(`source.${project.source.kind}`)} ·{" "}
          <SizeLine project={project} />
        </p>
      </header>
      <MachineSection workspaceId={workspaceId} project={project} />
      <Section title={t("activity.title")}>
        {activity.isError ? (
          <p role="alert" className="text-danger text-sm">
            {errorText(activity.error)}
          </p>
        ) : activity.data === undefined ? null : (
          <>
            <CalendarCard activity={activity.data} names={names} />
            <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,420px),1fr))] gap-3.5">
              <FortnightCards activity={activity.data} />
              <CrewCard
                activity={activity.data}
                sessions={sessions}
                names={names}
              />
            </div>
          </>
        )}
      </Section>
      <Section title={t("code.inbox")}>
        {sessions.length === 0 ? (
          <p className="t3 text-sm">{t("code.noSession")}</p>
        ) : (
          <div className="flex flex-col gap-1">
            {sessions.map((session) => (
              <SessionRow
                key={session.id}
                session={session}
                active={false}
                onOpen={() => nav.onOpen(session)}
              />
            ))}
          </div>
        )}
      </Section>
    </main>
  );
}
