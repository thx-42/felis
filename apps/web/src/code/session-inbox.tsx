import type { Project, ProjectSession } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { NewProjectCard } from "../projects/new-project-card.tsx";
import { dotClass } from "../projects/project-card.tsx";
import { useProjects } from "../projects/queries.ts";
import { useProjectSessions } from "./sessions-queries.ts";
import type { Target } from "./target.ts";

/** Merged and closed say so by their colour; an open one by what its agent does. */
function dotOf(session: ProjectSession): string {
  if (session.state === "merged") return "bg-ok";
  if (session.state === "closed") return "bg-ink-3";
  if (session.activity === "working") return "animate-pulse bg-accent";
  if (session.activity === "waiting") return "bg-warn";
  return "bg-ink-3/60";
}

export function SessionRow({
  session,
  active,
  onOpen,
}: {
  session: ProjectSession;
  active: boolean;
  onOpen: () => void;
}) {
  const { t } = useTranslation("projects");
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-current={active ? "true" : undefined}
      className={cn(
        "flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-sm text-ink-2 hover:bg-hover",
        active && "bg-raised text-ink shadow-[inset_0_0_0_1px_var(--line-2)]",
      )}
    >
      <span
        aria-hidden="true"
        className={cn("size-[7px] flex-none rounded-full", dotOf(session))}
      />
      <span className="min-w-0 flex-1 truncate">{session.title}</span>
      {session.state === "active" ? (
        session.activity === "waiting" ? (
          <span className="text-warn text-xs">{t("code.state.waiting")}</span>
        ) : null
      ) : (
        <span className="t3 text-xs">{t(`code.state.${session.state}`)}</span>
      )}
    </button>
  );
}

function ProjectGroup({
  workspaceId,
  project,
  activeId,
  active,
  onOpen,
  onProject,
  onChat,
  onNew,
}: {
  workspaceId: string;
  project: Project;
  activeId: string | undefined;
  /** Set when the project itself, or its conversation, is the open one. */
  active: "overview" | "chat" | undefined;
  onOpen: (session: ProjectSession) => void;
  onProject: (project: Project) => void;
  onChat: (project: Project) => void;
  onNew: (project: Project) => void;
}) {
  const { t } = useTranslation("projects");
  const [open, setOpen] = useState(true);
  const sessions = useProjectSessions(workspaceId, project.id).data ?? [];
  return (
    <section className="flex flex-col gap-0.5">
      <div className="flex h-7 items-center gap-1 px-1">
        <button
          type="button"
          className="icon-btn size-6"
          aria-expanded={open}
          aria-label={t("code.fold", { name: project.name })}
          onClick={() => setOpen(!open)}
        >
          {open ? "▾" : "▸"}
        </button>
        <button
          type="button"
          onClick={() => onProject(project)}
          aria-current={active === "overview" ? "true" : undefined}
          className={cn(
            "flex h-7 min-w-0 flex-1 items-center gap-2 rounded-md px-1.5 text-left text-sm font-semibold text-ink-2 hover:bg-hover",
            active === "overview" &&
              "bg-raised text-ink shadow-[inset_0_0_0_1px_var(--line-2)]",
          )}
        >
          <span className={cn("dot flex-none", dotClass[project.state])} />
          <span className="truncate">{project.name}</span>
        </button>
        <button
          type="button"
          className="icon-btn size-6"
          aria-label={t("code.newIn", { name: project.name })}
          onClick={() => onNew(project)}
        >
          +
        </button>
      </div>
      {open ? (
        <button
          type="button"
          onClick={() => onChat(project)}
          aria-current={active === "chat" ? "true" : undefined}
          className={cn(
            "flex h-8 w-full items-center gap-2 rounded-md px-2 text-left text-sm text-ink-2 hover:bg-hover",
            active === "chat" &&
              "bg-raised text-ink shadow-[inset_0_0_0_1px_var(--line-2)]",
          )}
        >
          <span
            aria-hidden="true"
            className="size-[7px] flex-none rounded-full bg-ink-3/30"
          />
          <span className="min-w-0 flex-1 truncate">
            {t("code.projectChat")}
          </span>
        </button>
      ) : null}
      {open
        ? sessions.map((session) => (
            <SessionRow
              key={session.id}
              session={session}
              active={session.id === activeId}
              onOpen={() => onOpen(session)}
            />
          ))
        : null}
    </section>
  );
}

/** Every project and its sessions, as an inbox (R1): one click opens one. */
export function SessionInbox({
  workspaceId,
  target,
  onOpen,
  onProject,
  onChat,
  onNew,
}: {
  workspaceId: string;
  /** What is open; absent on the list of all projects. */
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
  return (
    <nav
      aria-label={t("code.inbox")}
      className="flex h-full min-h-0 flex-col gap-2 overflow-y-auto bg-(--sidebar) p-2"
    >
      <h2 className="flex min-h-12 items-center border-b border-line px-2 text-base font-semibold">
        {t("title")}
      </h2>
      {projects.map((project) => (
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
          onOpen={onOpen}
          onProject={onProject}
          onChat={onChat}
          onNew={onNew}
        />
      ))}
      {/* The list of all projects has its own, larger one. */}
      {target === undefined ? null : (
        <NewProjectCard workspaceId={workspaceId} className="flex-none" />
      )}
    </nav>
  );
}
