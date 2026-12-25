import type { ProjectSession } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { Pill } from "../kit/bits.tsx";
import { useMergeReview } from "./review-queries.ts";
import { SessionActions } from "./session-actions.tsx";
import { sessionState } from "./session-inbox.tsx";

/** The branch of a session, what merging would bring, and its Git actions. */
export function SessionGit({
  workspaceId,
  session,
  running,
}: {
  workspaceId: string;
  session: ProjectSession;
  running: boolean;
}) {
  const { t } = useTranslation("projects");
  const active = session.state === "active" && running;
  const review = useMergeReview(workspaceId, session, active);
  const state = sessionState(session, t);
  const found = active ? review.data : undefined;
  const tone = {
    q: "ask",
    g: "good",
    a: "accent",
    r: "plain",
    "": "plain",
  } as const;
  return (
    <div className="m-code-git">
      <div className="m-box">
        <div className="m-row">
          <span className="m-tx">{t("code.branch.label")}</span>
          <span className="m-val m-mono">
            {session.branch ?? session.baseBranch}
          </span>
        </div>
        <div className="m-row">
          <span className="m-tx">{t("code.git.base")}</span>
          <span className="m-val m-mono">{session.baseBranch}</span>
        </div>
        <div className="m-row">
          <span className="m-tx">{t("code.git.state")}</span>
          <Pill tone={tone[state.tone]}>{state.label}</Pill>
        </div>
        {found === undefined ? null : (
          <div className="m-row">
            <span className="m-tx">{t("code.git.summary")}</span>
            <span className="m-val m-mono">
              {t("code.git.files", {
                count: found.files.length,
                commits: found.commits,
              })}
            </span>
          </div>
        )}
      </div>
      {found === undefined ? null : (
        <p
          role={found.conflicts.length === 0 ? undefined : "alert"}
          className={
            found.conflicts.length === 0
              ? "m-pc2 m-g m-code-gitok"
              : "m-code-err"
          }
        >
          {found.conflicts.length === 0
            ? t("code.git.noConflict", { base: session.baseBranch })
            : t("code.git.conflicts", {
                base: session.baseBranch,
                files: found.conflicts.join(", "),
              })}
        </p>
      )}
      <div className="m-code-actions m-code-gitacts">
        <SessionActions workspaceId={workspaceId} session={session} />
      </div>
    </div>
  );
}
