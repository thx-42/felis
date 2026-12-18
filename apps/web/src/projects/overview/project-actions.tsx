import type { Project } from "@felis/shared";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import type { CodeNav } from "../../code/target.ts";
import { errorText } from "../../settings/errors.ts";
import { Button } from "../../ui/button.tsx";
import { type CardDialog, CardDialogs } from "../project-dialogs.tsx";
import { useStartProject, useStopProject } from "../queries.ts";

const icon = {
  plus: "M12 5v14M5 12h14",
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

/** The project's actions on the right of its single bar: open a tool, power, settings, a new session. */
export function ProjectActions({
  workspaceId,
  project,
  nav,
  tools,
}: {
  workspaceId: string;
  project: Project;
  nav: CodeNav;
  /** The « Ouvrir » menu of the panes, when there are panes to open. */
  tools?: ReactNode;
}) {
  const { t } = useTranslation("projects");
  const start = useStartProject(workspaceId);
  const stop = useStopProject(workspaceId);
  const [dialog, setDialog] = useState<CardDialog | null>(null);
  const transitional =
    project.state === "starting" || project.state === "stopping";
  const running = project.state === "running";
  const power = running ? stop : start;
  const showPower = running || transitional;
  const failure = start.error ?? stop.error;
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        {tools}
        {showPower ? (
          <button
            type="button"
            aria-label={t(running ? "power.stop" : "power.start")}
            title={t(running ? "power.stop" : "power.start")}
            disabled={transitional || power.isPending}
            className="icon-btn"
            onClick={() => power.mutate(project.id)}
          >
            <Icon d={icon.power} />
          </button>
        ) : null}
        <button
          type="button"
          aria-label={t("menu.settings")}
          title={t("menu.settings")}
          className="icon-btn"
          onClick={() => setDialog({ kind: "settings", project })}
        >
          <Icon d={icon.settings} />
        </button>
        <Button variant="accent" onClick={() => nav.onNew(project)}>
          <Icon d={icon.plus} />
          {t("overview.newSession")}
        </Button>
      </div>
      {failure === null ? null : (
        <p role="alert" className="basis-full text-right text-xs text-danger">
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
