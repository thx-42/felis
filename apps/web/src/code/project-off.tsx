import { useState } from "react";
import { useTranslation } from "react-i18next";
import { PowerControl } from "../projects/project-card.tsx";
import { useProjects } from "../projects/queries.ts";
import { errorText } from "../settings/errors.ts";

/** Where the page and the terminal would be: the project is off, turn it on here. */
export function ProjectOff({
  workspaceId,
  projectId,
}: {
  workspaceId: string;
  projectId: string;
}) {
  const { t } = useTranslation("projects");
  const [error, setError] = useState<Error | null>(null);
  const project = useProjects(workspaceId).data?.projects.find(
    (entry) => entry.id === projectId,
  );
  return (
    <div className="m-code-off">
      <p className="m-hint2">{t("code.stopped")}</p>
      {project === undefined ? null : (
        <PowerControl
          project={project}
          workspaceId={workspaceId}
          onError={setError}
        />
      )}
      {error === null ? null : (
        <p role="alert" className="m-code-err">
          {errorText(error)}
        </p>
      )}
    </div>
  );
}
