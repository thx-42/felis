import type { Project, ProjectSession, SessionChange } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useSidebar } from "../app-views/queries.ts";
import { MemberAvatar } from "../avatar/member-avatar.tsx";
import { Dither, IconTile, Pill } from "../kit/bits.tsx";
import { Chips, SearchField } from "../kit/controls.tsx";
import { skin } from "../kit/hue.ts";
import { useMachineNames } from "../projects/machine-name.ts";
import { NewProjectDialog } from "../projects/new-project-dialog.tsx";
import { CardMenu } from "../projects/project-card.tsx";
import { type CardDialog, CardDialogs } from "../projects/project-dialogs.tsx";
import { filterProjects, projectFilters } from "../projects/project-form.ts";
import { useMachines, useProjects } from "../projects/queries.ts";
import { errorText } from "../settings/errors.ts";
import { ToolPage } from "../shell/tool-page.tsx";
import { useWorkspaceChanges } from "./changes-queries.ts";
import { QuickStart } from "./quick-start.tsx";
import { sessionState } from "./session-inbox.tsx";
import {
  SessionStats,
  stateWithPullRequest,
  statsFor,
} from "./session-stats.tsx";
import { useWorkspaceSessions } from "./sessions-queries.ts";
import type { CodeNav } from "./target.ts";

const tone = {
  q: "ask",
  g: "good",
  a: "accent",
  r: "plain",
  "": "plain",
} as const;

type Member = Parameters<typeof MemberAvatar>[0]["member"];

function ConversationLine({
  session,
  member,
  agentName,
  projectName,
  change,
  onOpen,
}: {
  session: ProjectSession;
  member: Member;
  agentName: string;
  projectName: string;
  change: SessionChange | undefined;
  onOpen: () => void;
}) {
  const { t } = useTranslation("projects");
  const state = sessionState(session, t);
  const label = stateWithPullRequest(session, change, t) ?? state.label;
  return (
    <button type="button" className="m-row" onClick={onOpen}>
      <MemberAvatar
        member={member}
        size={40}
        writing={session.activity === "working"}
      />
      <span className="m-tx">
        <b>{session.title}</b>
        <p>
          {agentName}, {projectName}
        </p>
      </span>
      <SessionStats change={statsFor(session, change)} />
      <Pill tone={tone[state.tone]}>{label}</Pill>
    </button>
  );
}

function ConversationsSection({
  workspaceId,
  projects,
  nav,
}: {
  workspaceId: string;
  projects: readonly Project[];
  nav: CodeNav;
}) {
  const { t } = useTranslation("projects");
  const members = useSidebar(workspaceId).data?.members ?? [];
  const sessions = useWorkspaceSessions(
    workspaceId,
    projects.map((project) => project.id),
  );
  const changes = useWorkspaceChanges(
    workspaceId,
    projects.map((project) => project.id),
  );
  const projectName = (id: string) =>
    projects.find((project) => project.id === id)?.name ?? "";
  const memberOf = (memberId: string) =>
    members.find((member) => member.id === memberId);
  return (
    <>
      <h2 className="m-sec">{t("code.conversations")}</h2>
      {sessions.length === 0 ? (
        <p className="m-emp">{t("code.noSession")}</p>
      ) : (
        <div className="m-lst">
          {sessions.map((session) => {
            const member = memberOf(session.agentMemberId);
            return (
              <ConversationLine
                key={session.id}
                session={session}
                member={member}
                agentName={member?.displayName ?? t("code.who.agent")}
                projectName={projectName(session.projectId)}
                change={changes.get(session.id)}
                onOpen={() => nav.onOpen(session)}
              />
            );
          })}
        </div>
      )}
    </>
  );
}

function ProjectLine({
  workspaceId,
  project,
  machineName,
  onOpen,
  onDialog,
}: {
  workspaceId: string;
  project: Project;
  machineName: string;
  onOpen: () => void;
  onDialog: (dialog: CardDialog) => void;
}) {
  const { t } = useTranslation("projects");
  const online = project.state === "running";
  return (
    <div className="m-code-row">
      <button type="button" className="m-row" onClick={onOpen}>
        <IconTile name="code" />
        <span className="m-tx">
          <b>{project.name}</b>
          <p>
            {machineName}, {t(`code.project.short.${project.state}`)}
          </p>
        </span>
        <Pill tone={online ? "good" : "plain"}>
          {t(`code.project.status.${project.state}`)}
        </Pill>
      </button>
      <CardMenu
        project={project}
        workspaceId={workspaceId}
        onError={() => undefined}
        onSettings={() => onDialog({ kind: "settings", project })}
        onArchive={() => onDialog({ kind: "archive", project })}
        onDelete={() => onDialog({ kind: "delete", project })}
      />
    </div>
  );
}

function ProjectsSection({
  workspaceId,
  projects,
  filter,
  query,
  onFilter,
  onQuery,
  onOpen,
  onDialog,
}: {
  workspaceId: string;
  projects: readonly Project[];
  filter: (typeof projectFilters)[number];
  query: string;
  onFilter: (filter: (typeof projectFilters)[number]) => void;
  onQuery: (query: string) => void;
  onOpen: (project: Project) => void;
  onDialog: (dialog: CardDialog) => void;
}) {
  const { t } = useTranslation("projects");
  const machines = useMachines().data ?? [];
  const names = useMachineNames();
  const searched = filterProjects(projects, filter).filter((project) =>
    project.name.toLowerCase().includes(query.trim().toLowerCase()),
  );
  return (
    <>
      <h2 className="m-sec">{t("code.projects")}</h2>
      <div className="m-code-filters">
        <Chips
          label={t("code.projects")}
          value={filter}
          options={projectFilters.map((name) => ({
            id: name,
            label: t(`filters.${name}`),
          }))}
          onChange={onFilter}
        />
        <SearchField
          placeholder={t("search")}
          value={query}
          onChange={onQuery}
        />
      </div>
      {searched.length === 0 ? (
        <p className="m-emp">{t("empty")}</p>
      ) : (
        <div className="m-lst">
          {searched.map((project) => (
            <ProjectLine
              key={project.id}
              workspaceId={workspaceId}
              project={project}
              machineName={names.line(
                machines.find((machine) => machine.id === project.machineId),
              )}
              onOpen={() => onOpen(project)}
              onDialog={onDialog}
            />
          ))}
        </div>
      )}
    </>
  );
}

function StartSection({
  workspaceId,
  projects,
  chosen,
  onChosen,
  onCreated,
  onNew,
}: {
  workspaceId: string;
  projects: readonly Project[];
  chosen: string | undefined;
  onChosen: (id: string) => void;
  onCreated: (session: ProjectSession) => void;
  onNew: () => void;
}) {
  const { t } = useTranslation("projects");
  const picked =
    projects.find((project) => project.id === chosen) ?? projects[0];
  if (picked === undefined) {
    return (
      <>
        <section className="m-pan m-ovv m-code-start" style={skin({ h: 200 })}>
          <Dither />
          <h3>{t("code.make.title")}</h3>
          <p className="m-code-start-hint">{t("empty")}</p>
        </section>
        <button
          type="button"
          className="m-bt m-go m-code-first"
          onClick={onNew}
        >
          {t("new")}
        </button>
      </>
    );
  }
  return (
    <QuickStart
      key={picked.id}
      workspaceId={workspaceId}
      project={picked}
      projects={projects}
      onProject={onChosen}
      onCreated={onCreated}
    />
  );
}

/** The code page: one composer, every conversation, and the projects (TP.code). */
export function CodeHome({
  workspaceId,
  nav,
}: {
  workspaceId: string;
  nav: CodeNav;
}) {
  const { t } = useTranslation("projects");
  const projectsQuery = useProjects(workspaceId);
  const [filter, setFilter] = useState<(typeof projectFilters)[number]>("all");
  const [query, setQuery] = useState("");
  const [chosen, setChosen] = useState<string | undefined>(undefined);
  const [creating, setCreating] = useState(false);
  const [dialog, setDialog] = useState<CardDialog | null>(null);
  const all = projectsQuery.data?.projects ?? [];
  const active = all.filter((project) => project.state !== "archived");
  return (
    <ToolPage
      workspaceId={workspaceId}
      title={t("code.title")}
      text={t("code.subtitle")}
      action={
        <button
          type="button"
          className="m-bt"
          onClick={() => setCreating(true)}
        >
          {t("code.newProject")}
        </button>
      }
    >
      {projectsQuery.isError ? (
        <p role="alert" className="m-err">
          {errorText(projectsQuery.error)}
        </p>
      ) : (
        <>
          <StartSection
            workspaceId={workspaceId}
            projects={active}
            chosen={chosen}
            onChosen={setChosen}
            onCreated={nav.onOpen}
            onNew={() => setCreating(true)}
          />
          <ConversationsSection
            workspaceId={workspaceId}
            projects={active}
            nav={nav}
          />
          <ProjectsSection
            workspaceId={workspaceId}
            projects={all}
            filter={filter}
            query={query}
            onFilter={setFilter}
            onQuery={setQuery}
            onOpen={nav.onProject}
            onDialog={setDialog}
          />
        </>
      )}
      {creating ? (
        <NewProjectDialog
          workspaceId={workspaceId}
          onClose={() => setCreating(false)}
        />
      ) : null}
      {dialog === null ? null : (
        <CardDialogs
          workspaceId={workspaceId}
          dialog={dialog}
          onClose={() => setDialog(null)}
        />
      )}
    </ToolPage>
  );
}
