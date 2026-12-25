import type { ProjectSession } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog } from "../app-views/form-dialog.tsx";
import { useCodeSettings } from "../settings/code-queries.ts";
import { errorText } from "../settings/errors.ts";
import {
  useCommitSession,
  useMergeReview,
  useMergeSession,
  usePullRequest,
  usePushSession,
} from "./review-queries.ts";

type Ids = { workspaceId: string; session: ProjectSession };

function CommitDialog({
  workspaceId,
  session,
  onCommitted,
  onClose,
}: Ids & { onCommitted: () => void; onClose: () => void }) {
  const { t } = useTranslation("projects");
  const [message, setMessage] = useState("");
  const commit = useCommitSession(workspaceId, session);
  return (
    <FormDialog
      title={t("code.git.commitTitle")}
      submitLabel={t("code.git.commit")}
      canSubmit={message.trim() !== ""}
      state={commit}
      onClose={onClose}
      onSubmit={() =>
        commit.mutate(message.trim(), {
          onSuccess: () => {
            onClose();
            onCommitted();
          },
        })
      }
    >
      <label className="m-lb">
        {t("code.git.message")}
        <textarea
          className="m-fld m-gta"
          rows={3}
          value={message}
          onChange={(event) => setMessage(event.target.value)}
        />
      </label>
    </FormDialog>
  );
}

/** The merge dialog's checkbox starts from the space's code settings. */
function useDropBranch(workspaceId: string) {
  const saved = useCodeSettings(workspaceId).data?.settings.dropBranchOnMerge;
  const [chosen, setChosen] = useState<boolean | undefined>(undefined);
  return [chosen ?? saved ?? true, setChosen] as const;
}

function MergeDialog({
  workspaceId,
  session,
  onClose,
}: Ids & { onClose: () => void }) {
  const { t } = useTranslation("projects");
  const review = useMergeReview(workspaceId, session, true);
  const merge = useMergeSession(workspaceId, session);
  const [drop, setDrop] = useDropBranch(workspaceId);
  const found = review.data;
  const conflicts = found?.conflicts ?? [];
  const uncommitted = found?.uncommitted ?? [];
  return (
    <FormDialog
      title={t("code.git.mergeTitle", { title: session.title })}
      submitLabel={t("code.git.merge")}
      canSubmit={
        found !== undefined &&
        conflicts.length === 0 &&
        uncommitted.length === 0
      }
      state={merge}
      onClose={onClose}
      onSubmit={() => merge.mutate(drop, { onSuccess: onClose })}
    >
      <p className="m-mono m-code-mergeline">
        {t("code.git.mergeInto", {
          branch: session.branch ?? "",
          base: session.baseBranch,
        })}
      </p>
      {found === undefined ? null : (
        <>
          <p className="m-hint2 m-code-mergefiles">
            {t("code.git.files", {
              count: found.files.length,
              commits: found.commits,
            })}
          </p>
          <ul className="m-code-mergelist m-mono">
            {found.files.map((file) => (
              <li key={file.path}>
                <span className="m-mono m-gr">{file.path}</span>
                <span className="m-ad">
                  <b className="m-plus">+{file.added}</b>
                  <b className="m-mns">−{file.removed}</b>
                </span>
              </li>
            ))}
          </ul>
          {uncommitted.length === 0 ? null : (
            <p role="alert" className="m-code-err">
              {t("code.git.uncommitted", { files: uncommitted.join(", ") })}
            </p>
          )}
          <p
            role={conflicts.length === 0 ? undefined : "alert"}
            className={
              conflicts.length === 0 ? "m-pc2 m-g m-code-mergeok" : "m-code-err"
            }
          >
            {conflicts.length === 0
              ? t("code.git.noConflict", { base: session.baseBranch })
              : t("code.git.conflicts", {
                  base: session.baseBranch,
                  files: conflicts.join(", "),
                })}
          </p>
        </>
      )}
      <label className="m-flx m-code-check">
        <input
          type="checkbox"
          checked={drop}
          onChange={(event) => setDrop(event.target.checked)}
        />
        {t("code.git.dropBranch")}
      </label>
    </FormDialog>
  );
}

/** Commit, push, open the pull request, merge: what a person does with a session's work (D-178). */
export function SessionActions({ workspaceId, session }: Ids) {
  const { t } = useTranslation("projects");
  const [dialog, setDialog] = useState<"commit" | "merge" | null>(null);
  const push = usePushSession(workspaceId, session);
  const pr = usePullRequest(workspaceId, session).data?.url ?? null;
  if (session.state !== "active") return null;
  const close = () => setDialog(null);
  return (
    <>
      <button
        type="button"
        className="m-bt m-sm"
        onClick={() => setDialog("commit")}
      >
        {t("code.git.commit")}
      </button>
      {session.branch === null ? null : (
        <>
          <button
            type="button"
            className="m-bt m-sm"
            disabled={push.isPending}
            title={push.isError ? push.error.message : undefined}
            onClick={() => push.mutate()}
          >
            {push.isPending
              ? t("code.git.working")
              : push.isSuccess
                ? t("code.git.pushed")
                : t("code.git.push")}
          </button>
          {pr === null ? null : (
            <a className="m-bt m-sm" href={pr} target="_blank" rel="noreferrer">
              {t("code.git.pr")}
            </a>
          )}
          <button
            type="button"
            className="m-bt m-go m-sm"
            onClick={() => setDialog("merge")}
          >
            {t("code.git.merge")}
          </button>
        </>
      )}
      {push.error ? (
        <p role="alert" className="m-code-err">
          {errorText(push.error)}
        </p>
      ) : null}
      {dialog === "commit" ? (
        <CommitDialog
          workspaceId={workspaceId}
          session={session}
          onCommitted={push.reset}
          onClose={close}
        />
      ) : null}
      {dialog === "merge" ? (
        <MergeDialog
          workspaceId={workspaceId}
          session={session}
          onClose={close}
        />
      ) : null}
    </>
  );
}
