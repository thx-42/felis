import type { Project } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { useProjectSetup } from "./setup-queries.ts";

/** What the project is doing before it is ready, or why it is not: shown over its panes. */
export function SetupBanner({
  workspaceId,
  project,
}: {
  workspaceId: string;
  project: Project;
}) {
  const { t } = useTranslation("projects");
  const setup = useProjectSetup(workspaceId, project).data;
  const state =
    project.state === "starting" ? "starting" : (setup?.state ?? "none");
  if (state === "none" || state === "done") return null;
  const failed = state === "failed";
  return (
    <div role={failed ? "alert" : "status"} className="m-code-setup">
      <span className={failed ? "m-code-err" : "m-flx"}>
        {failed ? null : <span className="m-dot m-busy" />}
        {t(`code.setup.${state}`)}
      </span>
      {failed ? (
        <>
          <p className="m-hint2 m-code-setup-text">
            {t("code.setup.failedHint")}
          </p>
          {setup?.detail ? (
            <pre className="m-mono m-code-setup-pre">{setup.detail}</pre>
          ) : null}
        </>
      ) : null}
      {setup?.log ? (
        <details className="m-code-setup-logs" open={failed}>
          <summary>{t("code.setup.logs")}</summary>
          <pre className="m-mono m-code-setup-pre">{setup.log}</pre>
        </details>
      ) : null}
    </div>
  );
}
