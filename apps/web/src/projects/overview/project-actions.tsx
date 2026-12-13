import type { Project } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import type { CodeNav } from "../../code/target.ts";
import { cn } from "../../lib/cn.ts";
import { errorText } from "../../settings/errors.ts";
import { type CardDialog, CardDialogs } from "../project-dialogs.tsx";
import { useStartProject, useStopProject } from "../queries.ts";

const icon = {
  plus: "M12 5v14M5 12h14",
  chat: "M4 5h16v11H9l-5 4z",
  power: "M12 3v8M6.3 7a8 8 0 1 0 11.4 0",
  settings: "M4 7h10M18 7h2M4 17h4M12 17h8M16 5v4M10 15v4",
} as const;

function Icon({ d }: { d: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="size-[18px] flex-none"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={d} />
    </svg>
  );
}

const key = "btn h-10 gap-2 rounded-[10px] px-4 disabled:opacity-50";

/**
 * The project's actions as a toolbar beside its name: only the first is loud,
 * the power and the settings keep to their icons.
 */
export function ProjectActions({
  workspaceId,
  project,
  nav,
}: {
  workspaceId: string;
  project: Project;
  nav: CodeNav;
}) {
  const { t } = useTranslation("projects");
  const start = useStartProject(workspaceId);
  const stop = useStopProject(workspaceId);
  const [dialog, setDialog] = useState<CardDialog | null>(null);
  const transitional =
    project.state === "starting" || project.state === "stopping";
  const running = project.state === "running";
  const power = running ? stop : start;
  const failure = start.error ?? stop.error;
  return (
    <>
      <div className="ml-auto flex flex-wrap items-center gap-2">
        <button
          type="button"
          className={cn(key, "btn-accent")}
          onClick={() => nav.onNew(project)}
        >
          <Icon d={icon.plus} />
          {t("overview.newSession")}
        </button>
        <button
          type="button"
          className={key}
          onClick={() => nav.onChat(project)}
        >
          <Icon d={icon.chat} />
          {t("overview.chat")}
        </button>
        {project.state === "archived" ? null : (
          <button
            type="button"
            aria-label={t(running ? "power.stop" : "power.start")}
            title={t(running ? "power.stop" : "power.start")}
            disabled={transitional || power.isPending}
            className={cn(key, running ? "w-10 px-0" : "btn-primary")}
            onClick={() => power.mutate(project.id)}
          >
            <Icon d={icon.power} />
            {running ? null : t("power.start")}
          </button>
        )}
        <button
          type="button"
          aria-label={t("menu.settings")}
          title={t("menu.settings")}
          className={cn(key, "w-10 px-0")}
          onClick={() => setDialog({ kind: "settings", project })}
        >
          <Icon d={icon.settings} />
        </button>
      </div>
      {failure === null ? null : (
        <p role="alert" className="basis-full text-danger text-xs">
          {errorText(failure)}
        </p>
      )}
      {dialog === null ? null : (
        <CardDialogs
          workspaceId={workspaceId}
          dialog={dialog}
          onClose={() => setDialog(null)}
        />
      )}
    </>
  );
}
