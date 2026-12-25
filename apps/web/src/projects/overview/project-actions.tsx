import type { Project } from "@felis/shared";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import type { CodeNav } from "../../code/target.ts";
import { Icon } from "../../kit/icon.tsx";
import { errorText } from "../../settings/errors.ts";
import { type CardDialog, CardDialogs } from "../project-dialogs.tsx";
import { useStartProject, useStopProject } from "../queries.ts";

/** The project's actions on the right of its bar: tools, power, settings, a new session. */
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
      <div className="m-code-actions">
        {tools}
        {showPower ? (
          <button
            type="button"
            aria-label={t(running ? "power.stop" : "power.start")}
            title={t(running ? "power.stop" : "power.start")}
            disabled={transitional || power.isPending}
            className="m-ig"
            onClick={() => power.mutate(project.id)}
          >
            <Icon name={running ? "pause" : "play"} />
          </button>
        ) : null}
        <button
          type="button"
          aria-label={t("menu.settings")}
          title={t("menu.settings")}
          className="m-ig"
          onClick={() => setDialog({ kind: "settings", project })}
        >
          <Icon name="gear" />
        </button>
        <button
          type="button"
          className="m-bt m-go"
          aria-label={t("overview.newSession")}
          onClick={() => nav.onNew(project)}
        >
          <Icon name="plus" />
          <span className="max-md:hidden">{t("overview.newSession")}</span>
        </button>
      </div>
      {failure === null ? null : (
        <p role="alert" className="m-code-err">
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
