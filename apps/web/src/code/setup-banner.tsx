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
    <div
      role={failed ? "alert" : "status"}
      className="flex flex-none flex-col gap-1 border-b border-line bg-panel px-4 py-2 text-sm"
    >
      <span className={failed ? "text-danger" : "text-ink-2"}>
        {!failed && <span className="dot busy mr-2 inline-block" />}
        {t(`code.setup.${state}`)}
      </span>
      {failed ? (
        <>
          <p className="t3 text-xs">{t("code.setup.failedHint")}</p>
          {setup?.detail ? (
            <pre className="mono max-h-32 overflow-auto whitespace-pre-wrap text-xs text-ink-3">
              {setup.detail}
            </pre>
          ) : null}
        </>
      ) : null}
      {setup?.log ? (
        <details className="t3 text-xs" open={failed}>
          <summary className="cursor-pointer">{t("code.setup.logs")}</summary>
          <pre className="mono mt-1 max-h-48 overflow-auto whitespace-pre-wrap text-ink-3">
            {setup.log}
          </pre>
        </details>
      ) : null}
    </div>
  );
}
