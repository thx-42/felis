import type { Project } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { IconTile, Pill } from "../kit/bits.tsx";
import { CardMenu } from "../projects/project-card.tsx";
import type { CardDialog } from "../projects/project-dialogs.tsx";
import { errorText } from "../settings/errors.ts";

/** A project in the list, its state, and what its menu could not do. */
export function ProjectLine({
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
  const [error, setError] = useState<Error | null>(null);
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
        onError={setError}
        onSettings={() => onDialog({ kind: "settings", project })}
        onArchive={() => onDialog({ kind: "archive", project })}
        onDelete={() => onDialog({ kind: "delete", project })}
      />
      {error === null ? null : (
        <p role="alert" className="m-err">
          {errorText(error)}
        </p>
      )}
    </div>
  );
}
