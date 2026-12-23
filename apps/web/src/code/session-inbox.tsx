import type { Project, ProjectSession, SessionChange } from "@felis/shared";
import type { TFunction } from "i18next";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useSidebar } from "../app-views/queries.ts";
import { MemberAvatar } from "../avatar/member-avatar.tsx";
import { Icon } from "../kit/icon.tsx";
import { cn } from "../lib/cn.ts";
import { NewProjectCard } from "../projects/new-project-card.tsx";
import { useProjects } from "../projects/queries.ts";
import { useWorkspaceChanges } from "./changes-queries.ts";
import {
  SessionStats,
  stateWithPullRequest,
  statsFor,
} from "./session-stats.tsx";
import { useProjectSessions } from "./sessions-queries.ts";
import type { Target } from "./target.ts";

/** How a session reads beside its name: a word for what it does or came to. */
export function sessionState(
  session: ProjectSession,
  t: TFunction<"projects">,
): { label: string; tone: "q" | "g" | "r" | "a" | ""; mark: string } {
  if (session.state === "merged") {
    return { label: t("code.state.merged"), tone: "g", mark: "g" };
  }
  if (session.state === "closed") {
    return { label: t("code.state.closed"), tone: "", mark: "" };
  }
  if (session.activity === "waiting") {
    return { label: t("code.state.waiting"), tone: "q", mark: "q" };
  }
  if (session.activity === "working") {
    return { label: t("code.state.working"), tone: "r", mark: "r" };
  }
  return { label: t("code.state.idle"), tone: "", mark: "" };
}

/** One conversation in the code column: who works, its title, where it stands. */
export function SessionRow({
  session,
  active,
  member,
  change,
  onOpen,
}: {
  session: ProjectSession;
  active: boolean;
  member: Parameters<typeof MemberAvatar>[0]["member"];
  change?: SessionChange | undefined;
  onOpen: () => void;
}) {
  const { t } = useTranslation("projects");
  const state = sessionState(session, t);
  const pullRequest = stateWithPullRequest(session, change, t);
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-current={active ? "true" : undefined}
      className={cn("m-ctr", active && "m-on")}
    >
      <MemberAvatar
        member={member}
        size={30}
        writing={session.activity === "working"}
      />
      <span className="m-gr">
        <b>{session.title}</b>
        <small
          className={
            pullRequest !== undefined
              ? "m-a"
              : state.mark
                ? `m-${state.mark}`
                : undefined
          }
        >
          {pullRequest ?? state.label}
        </small>
      </span>
      <SessionStats change={statsFor(session, change)} />
    </button>
  );
}

/** The conversation the whole project shares, outside any session. */
export function ProjectChatRow({
  active,
  onOpen,
}: {
  active: boolean;
  onOpen: () => void;
}) {
  const { t } = useTranslation("projects");
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-current={active ? "true" : undefined}
      className={cn("m-ctr m-ctr-chat", active && "m-on")}
    >
      <span className="m-ic m-code-ic">
        <Icon name="msg" />
      </span>
      <span className="m-gr">
        <b>{t("code.projectChat")}</b>
      </span>
    </button>
  );
}

function ProjectGroup({
  workspaceId,
  project,
  activeId,
  active,
  changes,
  onOpen,
  onProject,
  onChat,
  onNew,
}: {
  workspaceId: string;
  project: Project;
  activeId: string | undefined;
  active: "overview" | "chat" | undefined;
  changes: ReadonlyMap<string, SessionChange>;
  onOpen: (session: ProjectSession) => void;
  onProject: (project: Project) => void;
  onChat: (project: Project) => void;
  onNew: (project: Project) => void;
}) {
  const { t } = useTranslation("projects");
  const [open, setOpen] = useState(true);
  const members = useSidebar(workspaceId).data?.members ?? [];
  const sessions = useProjectSessions(workspaceId, project.id).data ?? [];
  return (
    <section className="m-code-pj">
      <div className="m-flx m-code-pjhead">
        <button
          type="button"
          className="m-ig m-code-mini"
          aria-expanded={open}
          aria-label={t("code.fold", { name: project.name })}
          onClick={() => setOpen(!open)}
        >
          <Icon name={open ? "down" : "go"} />
        </button>
        <button
          type="button"
          onClick={() => onProject(project)}
          aria-current={active === "overview" ? "true" : undefined}
          className={cn("m-code-pjname", active === "overview" && "m-on")}
        >
          <span className="truncate">{project.name}</span>
        </button>
        <button
          type="button"
          className="m-ig m-code-mini"
          aria-label={t("code.newIn", { name: project.name })}
          onClick={() => onNew(project)}
        >
          <Icon name="plus" />
        </button>
      </div>
      {open ? (
        <>
          <ProjectChatRow
            active={active === "chat"}
            onOpen={() => onChat(project)}
          />
          {sessions.map((session) => (
            <SessionRow
              key={session.id}
              session={session}
              active={session.id === activeId}
              member={members.find((one) => one.id === session.agentMemberId)}
              change={changes.get(session.id)}
              onOpen={() => onOpen(session)}
            />
          ))}
        </>
      ) : null}
    </section>
  );
}

/** Every project and its conversations, as the left column of the atelier (R1). */
export function SessionInbox({
  workspaceId,
  target,
  onOpen,
  onProject,
  onChat,
  onNew,
}: {
  workspaceId: string;
  target: Target | undefined;
  onOpen: (session: ProjectSession) => void;
  onProject: (project: Project) => void;
  onChat: (project: Project) => void;
  onNew: (project: Project) => void;
}) {
  const { t } = useTranslation("projects");
  const projects = (useProjects(workspaceId).data?.projects ?? []).filter(
    (project) => project.state !== "archived",
  );
  const fresh = target?.project ?? projects[0];
  const changes = useWorkspaceChanges(
    workspaceId,
    projects.map((project) => project.id),
  );
  return (
    <nav aria-label={t("code.inbox")} className="m-cts">
      {fresh === undefined ? null : (
        <button
          type="button"
          className="m-bt m-cnw"
          onClick={() => onNew(fresh)}
        >
          <Icon name="plus" />
          {t("code.newSession")}
        </button>
      )}
      {projects.length === 0 ? (
        <p className="m-emp">{t("empty")}</p>
      ) : (
        projects.map((project) => (
          <ProjectGroup
            key={project.id}
            workspaceId={workspaceId}
            project={project}
            activeId={target?.session?.id}
            active={
              project.id === target?.project.id &&
              (target.view === "overview" || target.view === "chat")
                ? target.view
                : undefined
            }
            changes={changes}
            onOpen={onOpen}
            onProject={onProject}
            onChat={onChat}
            onNew={onNew}
          />
        ))
      )}
      <NewProjectCard workspaceId={workspaceId} className="m-code-inbox-new" />
    </nav>
  );
}
