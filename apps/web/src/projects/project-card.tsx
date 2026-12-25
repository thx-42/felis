import type { Project } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { ButtonMenu } from "../app-views/menu.tsx";
import { Icon } from "../kit/icon.tsx";
import { type CardAction, cardActions } from "./project-form.ts";
import {
  useRestoreProject,
  useStartProject,
  useStopProject,
} from "./queries.ts";
import { SizeText } from "./resources-field.tsx";

/** « 2 CPU · 4 Go · 10 Go » of a project's size. */
export function SizeLine({ project }: { project: Project }) {
  return <SizeText resources={project} />;
}

/** The power button of a project: on, off, or the state in progress. */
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
      <span className="m-flx m-code-busy" role="status">
        <span className="m-dot m-busy" />
        {t(`state.${project.state}`)}
      </span>
    );
  }
  // A project in error can be started again; an archived one cannot.
  if (project.state === "archived") return null;
  const running = project.state === "running";
  const mutation = running ? stop : start;
  return (
    <button
      type="button"
      className="m-bt m-sm"
      disabled={busy}
      onClick={() => {
        onError(null);
        mutation.mutate(project.id, { onError });
      }}
    >
      {running ? t("power.stop") : t("power.start")}
    </button>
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
      className="m-ig"
      entries={cardActions(project.state).map((action) => ({
        label: t(`menu.${action}`),
        onSelect: run[action],
        ...(action === "delete" ? { danger: true } : {}),
      }))}
    >
      <Icon name="dots" />
    </ButtonMenu>
  );
}
