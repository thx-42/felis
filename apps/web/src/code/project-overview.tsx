import type { Project, ProjectSession, SessionChange } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { useSidebar } from "../app-views/queries.ts";
import { CrewCard, FortnightCards } from "../projects/overview/bars-cards.tsx";
import { CalendarCard } from "../projects/overview/calendar-card.tsx";
import { MachineSection } from "../projects/overview/machine-section.tsx";
import { ProjectStateCard } from "../projects/overview/project-state.tsx";
import { useProjectActivity } from "../projects/queries.ts";
import { errorText } from "../settings/errors.ts";
import { DitherDefs } from "../ui/dither.tsx";
import { useWorkspaceChanges } from "./changes-queries.ts";
import { ProjectChatRow, SessionRow } from "./session-inbox.tsx";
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
    <section className="m-code-ovsec">
      <h2 className="m-sec">{title}</h2>
      {children}
    </section>
  );
}

function SessionsSection({
  workspaceId,
  project,
  nav,
  sessions,
  changes,
}: {
  workspaceId: string;
  project: Project;
  nav: CodeNav;
  sessions: readonly ProjectSession[];
  changes: ReadonlyMap<string, SessionChange>;
}) {
  const { t } = useTranslation("projects");
  const members = useSidebar(workspaceId).data?.members ?? [];
  const chat = (
    <ProjectChatRow active={false} onOpen={() => nav.onChat(project)} />
  );
  if (sessions.length === 0) {
    return (
      <>
        <SessionStarters project={project} nav={nav} />
        <div className="m-lst">{chat}</div>
      </>
    );
  }
  return (
    <Section title={t("code.sessions.title")}>
      <div className="m-lst">
        {chat}
        {sessions.map((session) => (
          <SessionRow
            key={session.id}
            session={session}
            active={false}
            member={members.find(
              (member) => member.id === session.agentMemberId,
            )}
            change={changes.get(session.id)}
            onOpen={() => nav.onOpen(session)}
          />
        ))}
      </div>
    </Section>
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
        <p role="alert" className="m-err">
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
    return <p className="m-hint2 m-code-ovempty">{t("activity.emptyLine")}</p>;
  }
  return (
    <Section title={t("activity.title")}>
      <CalendarCard activity={activity.data} names={names} />
      <div className="m-code-ovgrid">
        <FortnightCards activity={activity.data} />
        <CrewCard activity={activity.data} sessions={sessions} names={names} />
      </div>
    </Section>
  );
}

/** A project opened from the code page: its state, its sessions, its activity. */
export function ProjectOverview({
  workspaceId,
  project,
  nav,
}: {
  workspaceId: string;
  project: Project;
  nav: CodeNav;
}) {
  const sessions = useProjectSessions(workspaceId, project.id).data ?? [];
  const changes = useWorkspaceChanges(workspaceId, [project.id]);
  const members = useSidebar(workspaceId).data?.members ?? [];
  const names = (memberId: string) =>
    members.find((member) => member.id === memberId)?.displayName ?? "?";
  return (
    <div className="m-sce m-code-overview">
      <DitherDefs />
      <div className="m-code-ovbody">
        <SetupBanner workspaceId={workspaceId} project={project} />
        {project.state === "running" ? (
          <MachineSection workspaceId={workspaceId} project={project} />
        ) : (
          <ProjectStateCard workspaceId={workspaceId} project={project} />
        )}
        <SessionsSection
          workspaceId={workspaceId}
          project={project}
          nav={nav}
          sessions={sessions}
          changes={changes}
        />
        <ActivitySection
          workspaceId={workspaceId}
          project={project}
          sessions={sessions}
          names={names}
        />
      </div>
    </div>
  );
}
