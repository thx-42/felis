import type { Project, ProjectSession } from "@felis/shared";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { useMe } from "../onboarding/queries.ts";
import { dotClass } from "../projects/project-card.tsx";
import { useProjects } from "../projects/queries.ts";
import { Button } from "../ui/button.tsx";
import { LineIcon } from "../ui/line-icon.tsx";
import { groupSessions } from "./session-groups.ts";
import { ListRow, SessionRow } from "./session-row.tsx";
import { useSessionsOf } from "./sessions-queries.ts";
import type { CodeNav, Target } from "./target.ts";

/** A project's name, which opens its page, and « + » for a conversation in it. */
function ProjectHeading({
  project,
  active,
  nav,
}: {
  project: Project;
  active: boolean;
  nav: CodeNav;
}) {
  const { t } = useTranslation("projects");
  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        onClick={() => nav.onProject(project)}
        aria-current={active ? "true" : undefined}
        className={cn(
          "flex min-h-8 min-w-0 flex-1 items-center gap-2 rounded-md px-2 text-left font-semibold text-[13px] text-ink-2 hover:bg-hover max-md:min-h-[var(--touch)]",
          active && "bg-raised text-ink shadow-[inset_0_0_0_1px_var(--line-2)]",
        )}
      >
        <span className={cn("dot flex-none", dotClass[project.state])} />
        <span className="truncate">{project.name}</span>
      </button>
      <button
        type="button"
        className="icon-btn size-7"
        aria-label={t("code.newIn", { name: project.name })}
        title={t("code.newIn", { name: project.name })}
        onClick={() => nav.onNew(project)}
      >
        <LineIcon d="M12 5v14M5 12h14" className="size-4" />
      </button>
    </div>
  );
}

/** The finished conversations of a project, out of the way until asked for. */
function Ended({
  sessions,
  activeId,
  nav,
}: {
  sessions: readonly ProjectSession[];
  activeId: string | undefined;
  nav: CodeNav;
}) {
  const { t } = useTranslation("projects");
  const [shown, setShown] = useState(false);
  if (sessions.length === 0) return null;
  // The open one stays visible, whatever the fold.
  const listed = shown
    ? sessions
    : sessions.filter((session) => session.id === activeId);
  return (
    <>
      <button
        type="button"
        aria-expanded={shown}
        onClick={() => setShown(!shown)}
        className="t3 flex min-h-7 items-center rounded-md px-2 text-left text-xs hover:bg-hover hover:text-ink-2 max-md:min-h-[var(--touch)]"
      >
        {t("code.list.ended", { count: sessions.length })}
      </button>
      {listed.map((session) => (
        <SessionRow
          key={session.id}
          session={session}
          active={session.id === activeId}
          onOpen={() => nav.onOpen(session)}
        />
      ))}
    </>
  );
}

/** The way out, back to the workspace whose column is hidden here (D-218). */
function BackLink({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation("projects");
  const name = useMe().data?.workspaces.find(
    (entry) => entry.id === workspaceId,
  )?.name;
  return (
    <Link
      to="/w/$workspaceId"
      params={{ workspaceId }}
      className="t3 flex min-h-8 min-w-0 items-center gap-1.5 rounded-md px-1.5 text-[13px] no-underline hover:bg-hover hover:text-ink max-md:min-h-[var(--touch)]"
    >
      <LineIcon d="M15 6l-6 6 6 6" className="size-4 flex-none" />
      <span className="truncate">{name ?? t("code.back")}</span>
    </Link>
  );
}

/** What waits for the person, then each project and its conversations (slice 33). */
export function SessionInbox({
  workspaceId,
  target,
  nav,
}: {
  workspaceId: string;
  target: Target | undefined;
  nav: CodeNav;
}) {
  const { t } = useTranslation("projects");
  const projects = (useProjects(workspaceId).data?.projects ?? []).filter(
    (project) => project.state !== "archived",
  );
  const { waiting, groups } = groupSessions(
    useSessionsOf(workspaceId, projects),
  );
  const activeId = target?.session?.id;
  const shows = (project: Project, view: Target["view"]) =>
    target?.view === view && target.project?.id === project.id;
  return (
    <nav
      aria-label={t("code.inbox")}
      className="flex h-full min-h-0 flex-1 flex-col bg-(--sidebar)"
    >
      <div className="flex flex-none flex-col gap-1.5 p-2">
        <BackLink workspaceId={workspaceId} />
        <Button variant="secondary" onClick={nav.onHome}>
          <LineIcon d="M12 5v14M5 12h14" className="size-4" />
          {t("code.newSession")}
        </Button>
      </div>
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-2">
        {waiting.length === 0 ? null : (
          <section className="flex flex-col gap-0.5">
            <h2 className="eyebrow px-2 pb-1">{t("code.list.waiting")}</h2>
            {waiting.map(({ project, session }) => (
              <SessionRow
                key={session.id}
                session={session}
                place={project.name}
                active={session.id === activeId}
                onOpen={() => nav.onOpen(session)}
              />
            ))}
          </section>
        )}
        {groups.map(({ project, active, ended }) => (
          <section key={project.id} className="flex flex-col gap-0.5">
            <ProjectHeading
              project={project}
              active={shows(project, "overview")}
              nav={nav}
            />
            {active.map((session) => (
              <SessionRow
                key={session.id}
                session={session}
                active={session.id === activeId}
                onOpen={() => nav.onOpen(session)}
              />
            ))}
            <ListRow
              active={shows(project, "chat")}
              dot="bg-ink-3/30"
              onOpen={() => nav.onChat(project)}
            >
              <span className="min-w-0 flex-1 truncate">
                {t("code.projectChat")}
              </span>
            </ListRow>
            <Ended sessions={ended} activeId={activeId} nav={nav} />
          </section>
        ))}
      </div>
      <div className="flex-none border-line border-t p-2">
        <button
          type="button"
          onClick={nav.onProjects}
          aria-current={target?.view === "projects" ? "true" : undefined}
          className="t3 flex min-h-8 w-full items-center rounded-md px-2 text-left text-[13px] hover:bg-hover hover:text-ink max-md:min-h-[var(--touch)]"
        >
          {t("code.manage")}
        </button>
      </div>
    </nav>
  );
}
