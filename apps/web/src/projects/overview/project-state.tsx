import type { Project } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Dither } from "../../kit/bits.tsx";
import { skin } from "../../kit/hue.ts";
import { Icon } from "../../kit/icon.tsx";
import { errorText } from "../../settings/errors.ts";
import { useStartProject } from "../queries.ts";

/** A project that is off: one quiet card, one button to wake it. */
export function ProjectStateCard({
  workspaceId,
  project,
}: {
  workspaceId: string;
  project: Project;
}) {
  const { t } = useTranslation("projects");
  const start = useStartProject(workspaceId);
  const [error, setError] = useState<Error | null>(null);
  const transitional =
    project.state === "starting" || project.state === "stopping";
  const archived = project.state === "archived";
  const failure = error ?? start.error;
  return (
    <section className="m-pan m-ovv m-code-statecard" style={skin({ h: 200 })}>
      <Dither />
      <span className="m-ic m-code-stateicon" aria-hidden="true">
        <Icon name="bolt" />
      </span>
      <div className="m-gr">
        <h2>
          {archived
            ? t("state.archived")
            : transitional
              ? t(`state.${project.state}`)
              : t("power.offTitle")}
        </h2>
        {archived || transitional ? null : <p>{t("power.offText")}</p>}
        {failure === null ? null : (
          <p role="alert" className="m-code-err">
            {errorText(failure)}
          </p>
        )}
      </div>
      {transitional ? (
        <span className="m-flx m-code-busy" role="status">
          <span className="m-dot m-busy" />
          {t(`state.${project.state}`)}
        </span>
      ) : archived ? null : (
        <button
          type="button"
          className="m-bt m-go m-sm"
          disabled={start.isPending}
          onClick={() => {
            setError(null);
            start.mutate(project.id, { onError: setError });
          }}
        >
          {t("power.start")}
        </button>
      )}
    </section>
  );
}
