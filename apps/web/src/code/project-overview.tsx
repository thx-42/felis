import type { Project, ProjectSession } from "@felis/shared";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useSidebar } from "../app-views/queries.ts";
import { cn } from "../lib/cn.ts";
import { useMachineNames } from "../projects/machine-name.ts";
import { CrewCard, FortnightCards } from "../projects/overview/bars-cards.tsx";
import { CalendarCard } from "../projects/overview/calendar-card.tsx";
import { MachineSection } from "../projects/overview/machine-section.tsx";
import { ProjectActions } from "../projects/overview/project-actions.tsx";
import { ProjectStateCard } from "../projects/overview/project-state.tsx";
import { dotClass, SizeLine } from "../projects/project-card.tsx";
import { useMachines, useProjectActivity } from "../projects/queries.ts";
import { errorText } from "../settings/errors.ts";
import { DitherDefs } from "../ui/dither.tsx";
import { SessionRow } from "./session-inbox.tsx";
import { SessionStarters } from "./session-starters.tsx";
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
      <h2 className="text-[15px] font-semibold">{title}</h2>
      {children}
    </section>
  );
}

function ArrowIcon({ d }: { d: string }) {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={d} />
    </svg>
  );
}

function OverviewHeader({
  workspaceId,
  project,
  nav,
  tools,
  onFold,
}: {
  workspaceId: string;
  project: Project;
  nav: CodeNav;
  tools?: ReactNode | undefined;
  onFold?: (() => void) | undefined;
}) {
  const { t } = useTranslation("projects");
  const machineNames = useMachineNames();
  const machines = useMachines().data ?? [];
  return (
    <header className="flex flex-none flex-wrap items-center gap-x-2 gap-y-2 border-b border-line px-3 py-2.5 md:px-6">
      <div className="flex items-center gap-0.5">
        {onFold === undefined ? null : (
          <button
            type="button"
            className="icon-btn"
            aria-label={t("code.foldInbox")}
            title={t("code.foldInbox")}
            onClick={onFold}
          >
            ◧
          </button>
        )}
        <Link
          to="/w/$workspaceId"
          params={{ workspaceId }}
          aria-label={t("code.back")}
          title={t("code.back")}
          className="icon-btn"
        >
          <ArrowIcon d="M15 6l-6 6 6 6" />
        </Link>
        <Link
          to="/w/$workspaceId/code"
          params={{ workspaceId }}
          search={{}}
          aria-label={t("code.manage")}
          title={t("code.manage")}
          className="icon-btn"
        >
          <ArrowIcon d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z" />
        </Link>
      </div>
      <div className="flex min-w-0 flex-1 flex-col gap-0.5">
        <div className="flex min-w-0 items-center gap-2.5">
          <h1 className="truncate text-[22px] font-semibold tracking-[-0.02em]">
            {project.name}
          </h1>
          <span className="chip shrink-0">
            <span className={cn("dot", dotClass[project.state])} />
            {t(`state.${project.state}`)}
          </span>
        </div>
        <p className="mono t3 truncate text-xs">
          {machineNames.line(
            machines.find((machine) => machine.id === project.machineId),
          )}{" "}
          · {t(`source.${project.source.kind}`)} ·{" "}
          <SizeLine project={project} />
        </p>
      </div>
      <ProjectActions
        workspaceId={workspaceId}
        project={project}
        nav={nav}
        {...(tools === undefined ? {} : { tools })}
      />
    </header>
  );
}

function SessionsSection({
  project,
  nav,
  sessions,
}: {
  project: Project;
  nav: CodeNav;
  sessions: readonly ProjectSession[];
}) {
  const { t } = useTranslation("projects");
  if (sessions.length === 0) {
    return <SessionStarters project={project} nav={nav} />;
  }
  return (
    <Section title={t("code.sessions.title")}>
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
    </Section>
  );
}

function ClockIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className="flex-none"
    >
      <circle cx="12" cy="12" r="8.5" />
      <path d="M12 7.5V12l3 2" />
    </svg>
  );
}

function ActivitySection({
  workspaceId,
  project,
  sessions,
  names,
}: {
  workspaceId: string;
  project: Project;
  sessions: readonly ProjectSession[];
  names: (memberId: string) => string;
}) {
  const { t } = useTranslation("projects");
  const activity = useProjectActivity(workspaceId, project.id);
  if (activity.isError) {
    return (
      <Section title={t("activity.title")}>
        <p role="alert" className="text-sm text-danger">
          {errorText(activity.error)}
        </p>
      </Section>
    );
  }
  if (activity.data === undefined) return null;
  const hasActivity = activity.data.days.some(
    (day) => day.messages > 0 || day.turns > 0 || day.tokens > 0,
  );
  if (!hasActivity) {
    return (
      <p className="flex items-center gap-2.5 rounded-xl border border-line px-4 py-3.5 text-[13px] text-ink-3">
        <ClockIcon />
        {t("activity.emptyLine")}
      </p>
    );
  }
  return (
    <Section title={t("activity.title")}>
      <CalendarCard activity={activity.data} names={names} />
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,420px),1fr))] gap-3.5">
        <FortnightCards activity={activity.data} />
        <CrewCard activity={activity.data} sessions={sessions} names={names} />
      </div>
    </Section>
  );
}

/** A project opened from the list: its state, its sessions, its activity. */
export function ProjectOverview({
  workspaceId,
  project,
  nav,
  tools,
  onFold,
}: {
  workspaceId: string;
  project: Project;
  nav: CodeNav;
  tools?: ReactNode | undefined;
  onFold?: (() => void) | undefined;
}) {
  const sessions = useProjectSessions(workspaceId, project.id).data ?? [];
  const members = useSidebar(workspaceId).data?.members ?? [];
  const names = (memberId: string) =>
    members.find((member) => member.id === memberId)?.displayName ?? "?";
  return (
    <main className="flex h-full min-w-0 flex-col bg-bg">
      <DitherDefs />
      <OverviewHeader
        workspaceId={workspaceId}
        project={project}
        nav={nav}
        tools={tools}
        onFold={onFold}
      />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto flex max-w-[1080px] flex-col gap-6 px-5 py-6 md:px-8 md:py-7">
          <SetupBanner workspaceId={workspaceId} project={project} />
          {project.state === "running" ? (
            <MachineSection workspaceId={workspaceId} project={project} />
          ) : (
            <ProjectStateCard workspaceId={workspaceId} project={project} />
          )}
          <SessionsSection project={project} nav={nav} sessions={sessions} />
          <ActivitySection
            workspaceId={workspaceId}
            project={project}
            sessions={sessions}
            names={names}
          />
        </div>
      </div>
    </main>
  );
}
