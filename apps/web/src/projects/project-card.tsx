import type { Project } from "@felis/shared";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ButtonMenu } from "../app-views/menu.tsx";
import { useProjectSessions } from "../code/sessions-queries.ts";
import { cn } from "../lib/cn.ts";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";
import { PixLoader } from "../ui/pix-loader.tsx";
import { type CardAction, cardActions } from "./project-form.ts";
import {
  useRestoreProject,
  useStartProject,
  useStopProject,
} from "./queries.ts";
import { SizeText } from "./resources-field.tsx";

export const dotClass: Record<Project["state"], string> = {
  running: "",
  starting: "busy",
  stopping: "busy",
  stopped: "off",
  archived: "off",
  error: "err",
};

/** « 2 CPU · 4 Go · 10 Go » of a project's size. */
export function SizeLine({ project }: { project: Project }) {
  return <SizeText resources={project} />;
}

/** The power button of a card: on, off, or the state in progress. */
export function PowerControl({
  project,
  workspaceId,
  onError,
}: {
  project: Project;
  workspaceId: string;
  onError: (error: Error | null) => void;
}) {
  const { t } = useTranslation("projects");
  const start = useStartProject(workspaceId);
  const stop = useStopProject(workspaceId);
  const busy = start.isPending || stop.isPending;
  if (project.state === "starting" || project.state === "stopping") {
    return (
      <span className="flex items-center gap-2 text-xs">
        <PixLoader />
        <span className="shimmer">{t(`state.${project.state}`)}</span>
      </span>
    );
  }
  // A project in error can be started again; an archived one cannot.
  if (project.state === "archived") return null;
  const running = project.state === "running";
  const mutation = running ? stop : start;
  return (
    <Button
      size="sm"
      variant="secondary"
      disabled={busy}
      onClick={() => {
        onError(null);
        mutation.mutate(project.id, { onError });
      }}
    >
      {running ? t("power.stop") : t("power.start")}
    </Button>
  );
}

/** The « ⋯ » menu of a project; its entries depend on the project's state. */
export function CardMenu({
  project,
  workspaceId,
  onError,
  onSettings,
  onArchive,
  onDelete,
}: {
  project: Project;
  workspaceId: string;
  onError: (error: Error | null) => void;
  onSettings: () => void;
  onArchive: () => void;
  onDelete: () => void;
}) {
  const { t } = useTranslation("projects");
  const restore = useRestoreProject(workspaceId);
  const run: Record<CardAction, () => void> = {
    settings: onSettings,
    archive: onArchive,
    delete: onDelete,
    restore: () => {
      onError(null);
      restore.mutate(project.id, { onError });
    },
  };
  return (
    <ButtonMenu
      label={t("menu.label")}
      className="icon-btn"
      entries={cardActions(project.state).map((action) => ({
        label: t(`menu.${action}`),
        onSelect: run[action],
        ...(action === "delete" ? { danger: true } : {}),
      }))}
    >
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M5 12h.01M12 12h.01M19 12h.01" />
      </svg>
    </ButtonMenu>
  );
}

export function ProjectCard({
  project,
  machineName,
  workspaceId,
  onSettings,
  onArchive,
  onDelete,
}: {
  project: Project;
  machineName: string;
  workspaceId: string;
  onSettings: () => void;
  onArchive: () => void;
  onDelete: () => void;
}) {
  const { t } = useTranslation("projects");
  const [error, setError] = useState<Error | null>(null);
  const sessions = useProjectSessions(workspaceId, project.id).data ?? [];
  const waiting = sessions.filter(
    (session) => session.activity === "waiting",
  ).length;
  return (
    <article className="card flex flex-col gap-3 overflow-hidden p-4">
      {/* A wash of the workspace's colour tops each card. */}
      <span
        aria-hidden="true"
        className="-mx-4 -mt-4 h-10 bg-gradient-to-r from-accent-soft to-transparent"
      />
      <div className="flex items-center gap-2">
        <h2 className="flex-1 truncate text-[15px] font-semibold">
          <Link
            to="/w/$workspaceId/code"
            params={{ workspaceId }}
            search={{ project: project.id }}
          >
            {project.name}
          </Link>
        </h2>
        <span className={cn("dot", dotClass[project.state])} />
        <span className="t2 text-xs">{t(`state.${project.state}`)}</span>
        <CardMenu
          project={project}
          workspaceId={workspaceId}
          onError={setError}
          onSettings={onSettings}
          onArchive={onArchive}
          onDelete={onDelete}
        />
      </div>
      <div className="flex items-center gap-3.5 text-[13px]">
        <span className="text-ink-2">{machineName}</span>
        <span className="chip">{t(`source.${project.source.kind}`)}</span>
      </div>
      <p className="t2 text-[13px]">
        {t("sessionCount", { count: sessions.length })}
        {waiting > 0 ? ` · ${t("waitingCount", { count: waiting })}` : ""}
      </p>
      <div className="t3 text-xs">
        <SizeLine project={project} />
      </div>
      <div className="flex min-h-7 items-center gap-2">
        <span className="flex-1" />
        <Button variant="ghost" size="sm" onClick={onSettings}>
          {t("menu.settings")}
        </Button>
        <Link
          to="/w/$workspaceId/code"
          params={{ workspaceId }}
          search={{ project: project.id }}
          className="btn btn-accent btn-sm"
        >
          {t("open")}
        </Link>
        <PowerControl
          project={project}
          workspaceId={workspaceId}
          onError={setError}
        />
      </div>
      {error === null ? null : (
        <p role="alert" className="text-xs text-danger">
          {errorText(error)}
        </p>
      )}
    </article>
  );
}
