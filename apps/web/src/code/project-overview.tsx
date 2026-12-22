import type { Project } from "@felis/shared";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { useMachineNames } from "../projects/machine-name.ts";
import { ProjectActions } from "../projects/overview/project-actions.tsx";
import { dotClass } from "../projects/project-card.tsx";
import { useMachines } from "../projects/queries.ts";
import { SessionRow } from "./session-row.tsx";
import { SessionStarters } from "./session-starters.tsx";
import { useProjectSessions } from "./sessions-queries.ts";
import { SetupBanner } from "./setup-banner.tsx";
import type { CodeNav } from "./target.ts";

function OverviewHeader({
  workspaceId,
  project,
  nav,
}: {
  workspaceId: string;
  project: Project;
  nav: CodeNav;
}) {
  const { t } = useTranslation("projects");
  const machineNames = useMachineNames();
  const machine = (useMachines().data ?? []).find(
    (entry) => entry.id === project.machineId,
  );
  return (
    <header className="flex flex-wrap items-center gap-x-4 gap-y-3">
      <div className="flex min-w-[min(100%,14rem)] flex-1 flex-col gap-1">
        <div className="flex min-w-0 items-center gap-2.5">
          <h1 className="h1 truncate">{project.name}</h1>
          <span className="chip shrink-0">
            <span className={cn("dot", dotClass[project.state])} />
            {t(`state.${project.state}`)}
          </span>
        </div>
        <p className="t3 truncate text-sm">
          {[machineNames.line(machine), t(`source.${project.source.kind}`)]
            .filter((part) => part !== "")
            .join(" · ")}
        </p>
      </div>
      <ProjectActions workspaceId={workspaceId} project={project} nav={nav} />
    </header>
  );
}

/** A project's own page: what is being done in it. Its machine and its figures
 * are in its settings (slice 33). */
export function ProjectOverview({
  workspaceId,
  project,
  nav,
  lead,
}: {
  workspaceId: string;
  project: Project;
  nav: CodeNav;
  lead: ReactNode;
}) {
  const { t } = useTranslation("projects");
  const sessions = useProjectSessions(workspaceId, project.id).data;
  return (
    <main className="flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-y-auto bg-bg">
      <div className="flex h-12 flex-none items-center px-2">{lead}</div>
      <SetupBanner workspaceId={workspaceId} project={project} />
      <div className="mx-auto flex w-full max-w-[860px] flex-col gap-8 px-5 pt-4 pb-10">
        <OverviewHeader workspaceId={workspaceId} project={project} nav={nav} />
        {sessions === undefined ? null : sessions.length === 0 ? (
          <SessionStarters project={project} nav={nav} />
        ) : (
          <section className="flex flex-col gap-2">
            <h2 className="font-semibold text-[15px]">
              {t("code.sessions.title")}
            </h2>
            <div className="flex flex-col gap-0.5">
              {sessions.map((session) => (
                <SessionRow
                  key={session.id}
                  session={session}
                  active={false}
                  onOpen={() => nav.onOpen(session)}
                />
              ))}
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
