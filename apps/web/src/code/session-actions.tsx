import type { ProjectSession } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog, fieldClass } from "../app-views/form-dialog.tsx";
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
      <label className="flex flex-col gap-1.5 text-sm">
        <span className="label">{t("code.git.message")}</span>
        <textarea
          className={fieldClass}
          rows={3}
          value={message}
          onChange={(event) => setMessage(event.target.value)}
        />
      </label>
    </FormDialog>
  );
}

function MergeDialog({
  workspaceId,
  session,
  onClose,
}: Ids & { onClose: () => void }) {
  const { t } = useTranslation("projects");
  const review = useMergeReview(workspaceId, session, true);
  const merge = useMergeSession(workspaceId, session);
  const [drop, setDrop] = useState(true);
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
      <p className="mono text-sm">
        {t("code.git.mergeInto", {
          branch: session.branch ?? "",
          base: session.baseBranch,
        })}
      </p>
      {found === undefined ? null : (
        <>
          <p className="t3 text-sm">
            {t("code.git.files", {
              count: found.files.length,
              commits: found.commits,
            })}
          </p>
          <ul className="max-h-40 overflow-y-auto text-[13px]">
            {found.files.map((file) => (
              <li key={file.path} className="flex gap-2 py-0.5">
                <span className="mono min-w-0 flex-1 truncate">
                  {file.path}
                </span>
                <span className="num text-ok">+{file.added}</span>
                <span className="num text-danger">−{file.removed}</span>
              </li>
            ))}
          </ul>
          {uncommitted.length === 0 ? null : (
            <p role="alert" className="text-sm text-danger">
              {t("code.git.uncommitted", { files: uncommitted.join(", ") })}
            </p>
          )}
          <p
            role={conflicts.length === 0 ? undefined : "alert"}
            className={
              conflicts.length === 0 ? "text-sm text-ok" : "text-sm text-danger"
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
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={drop}
          onChange={(e) => setDrop(e.target.checked)}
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
        className="btn btn-sm"
        onClick={() => setDialog("commit")}
      >
        {t("code.git.commit")}
      </button>
      {session.branch === null ? null : (
        <>
          <button
            type="button"
            className="btn btn-sm"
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
            <a
              className="btn btn-sm"
              href={pr}
              target="_blank"
              rel="noreferrer"
            >
              {t("code.git.pr")}
            </a>
          )}
          <button
            type="button"
            className="btn btn-accent btn-sm"
            onClick={() => setDialog("merge")}
          >
            {t("code.git.merge")}
          </button>
        </>
      )}
      {push.error ? (
        <p role="alert" className="text-xs text-danger">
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
