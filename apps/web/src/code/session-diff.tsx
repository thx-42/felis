import type { ProjectSession, SessionDiffScope } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog } from "../app-views/form-dialog.tsx";
import { useInbox } from "../chat/composer-inbox.ts";
import { cn } from "../lib/cn.ts";
import {
  useCheckpoints,
  useRestoreCheckpoint,
  useSessionDiff,
  useSessionDiffLines,
} from "./review-queries.ts";

const scopes: readonly SessionDiffScope[] = [
  "turn",
  "uncommitted",
  "commits",
  "branch",
];

const lineClass = {
  add: "m-pl",
  del: "m-mi",
  hunk: "m-code-hunk",
  context: "",
} as const;

const mark = { add: "+", del: "−", hunk: " ", context: " " } as const;

/** A comment being written under a line of the diff (D-187). */
function LineComment({
  path,
  line,
  code,
  onDone,
}: {
  path: string;
  line: number;
  code: string;
  onDone: () => void;
}) {
  const { t } = useTranslation("projects");
  const inbox = useInbox();
  const [text, setText] = useState("");
  return (
    <div className="m-cln m-code-comment">
      <textarea
        // biome-ignore lint/a11y/noAutofocus: the person just asked to comment this line
        autoFocus
        rows={2}
        value={text}
        placeholder={t("code.diff.commentPlaceholder")}
        aria-label={t("code.diff.commentLabel", { path, line })}
        onChange={(event) => setText(event.target.value)}
        className="m-fld m-gta"
      />
      <div className="m-flx">
        <button type="button" className="m-bt m-sm" onClick={onDone}>
          {t("code.git.cancel")}
        </button>
        <button
          type="button"
          className="m-bt m-go m-sm"
          disabled={text.trim() === "" || inbox === undefined}
          onClick={() => {
            inbox?.attach({
              label: `${path}:${line}`,
              text: t("code.diff.commentNote", {
                path,
                line,
                code: code.trim(),
                comment: text.trim(),
              }),
            });
            onDone();
          }}
        >
          {t("code.diff.attach")}
        </button>
      </div>
    </div>
  );
}

function Lines({
  workspaceId,
  session,
  scope,
  turn,
  path,
}: {
  workspaceId: string;
  session: ProjectSession;
  scope: SessionDiffScope;
  turn: number;
  path: string;
}) {
  const { t } = useTranslation("projects");
  const lines = useSessionDiffLines(workspaceId, session, scope, turn, path);
  const [commenting, setCommenting] = useState<number | undefined>(undefined);
  if (lines.data === undefined) return null;
  if (lines.data.binary) {
    return <p className="m-emp m-code-diff-msg">{t("code.diff.binary")}</p>;
  }
  return (
    <div className="m-code-lines">
      {lines.data.lines.map((line, index) => {
        const number = line.newLine ?? line.oldLine;
        const canComment = line.kind !== "hunk" && number !== null;
        const label = canComment
          ? t("code.diff.commentLabel", { path, line: number })
          : undefined;
        return (
          // A diff has no stable ids: the order is its identity.
          // biome-ignore lint/suspicious/noArrayIndexKey: see above
          <div key={index}>
            {canComment ? (
              <button
                type="button"
                className={cn("m-dl", lineClass[line.kind])}
                aria-label={label}
                title={label}
                onClick={() => setCommenting(index)}
              >
                <s>{number}</s>
                <u>{mark[line.kind]}</u>
                <span>{line.text}</span>
              </button>
            ) : (
              <div
                className={cn("m-dl m-code-dl-static", lineClass[line.kind])}
              >
                <s>{number ?? ""}</s>
                <u>{mark[line.kind]}</u>
                <span>{line.text}</span>
              </div>
            )}
            {commenting === index && number !== null ? (
              <LineComment
                path={path}
                line={number}
                code={line.text}
                onDone={() => setCommenting(undefined)}
              />
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

/** Goes back to the end of a turn, once told what that deletes. */
function RestoreTurn({
  workspaceId,
  session,
  turn,
}: {
  workspaceId: string;
  session: ProjectSession;
  turn: number;
}) {
  const { t } = useTranslation("projects");
  const restore = useRestoreCheckpoint(workspaceId, session);
  // The turn asked for: it must not move while the dialog is read.
  const [asked, setAsked] = useState<number | undefined>(undefined);
  return (
    <>
      <button
        type="button"
        className="m-bt m-sm"
        disabled={restore.isPending}
        onClick={() => setAsked(turn)}
      >
        {t("code.diff.restore", { n: turn })}
      </button>
      {asked === undefined ? null : (
        <FormDialog
          title={t("code.diff.restoreTitle", { n: asked })}
          submitLabel={t("code.diff.restoreConfirm")}
          canSubmit
          state={restore}
          onClose={() => setAsked(undefined)}
          onSubmit={() =>
            restore.mutate(asked, { onSuccess: () => setAsked(undefined) })
          }
        >
          <p className="text-sm">{t("code.diff.restoreBody", { n: asked })}</p>
        </FormDialog>
      )}
    </>
  );
}

/**
 * A session's work to review (D-178): what the last turn, the uncommitted
 * files, the commits or the whole branch changed, file by file, and a way
 * back to the files a turn left (D-177).
 */
export function SessionDiff({
  workspaceId,
  session,
  active,
}: {
  workspaceId: string;
  session: ProjectSession;
  /** Polling waits for the panel to be shown. */
  active: boolean;
}) {
  const { t } = useTranslation("projects");
  const [scope, setScope] = useState<SessionDiffScope>("uncommitted");
  const [open, setOpen] = useState<string | undefined>(undefined);
  const live = session.state === "active";
  const checkpoints = useCheckpoints(workspaceId, session, active && live);
  const last = checkpoints.data?.at(-1)?.n ?? 1;
  const diff = useSessionDiff(
    workspaceId,
    session,
    scope,
    last,
    active && live,
  );
  const files = diff.data?.files ?? [];
  const current = files.find((file) => file.path === open) ?? files[0];
  if (!live) {
    return <p className="m-emp m-code-diff-msg">{t("code.diff.over")}</p>;
  }
  return (
    <div className="m-code-diff">
      <div className="m-code-diffbar">
        <fieldset className="m-sgm" aria-label={t("code.diff.scopes")}>
          {scopes.map((name) => (
            <button
              key={name}
              type="button"
              aria-pressed={scope === name}
              className={cn(scope === name && "m-on")}
              onClick={() => {
                setScope(name);
                setOpen(undefined);
              }}
            >
              {t(`code.diff.scope.${name}`)}
            </button>
          ))}
        </fieldset>
        {scope === "turn" && last > 1 ? (
          <RestoreTurn
            workspaceId={workspaceId}
            session={session}
            turn={last - 1}
          />
        ) : null}
      </div>
      {current === undefined ? (
        <p className="m-emp m-code-diff-msg">{t("code.diff.empty")}</p>
      ) : (
        <div className="m-cdf">
          <div className="m-cfl">
            {files.map((file) => (
              <button
                key={file.path}
                type="button"
                aria-pressed={current.path === file.path}
                className={cn(current.path === file.path && "m-on")}
                onClick={() => setOpen(file.path)}
              >
                <span>{file.path}</span>
                <span className="m-ad">
                  <b className="m-plus">+{file.added}</b>
                  <b className="m-mns">−{file.removed}</b>
                </span>
              </button>
            ))}
          </div>
          <div className="m-cdl">
            <div className="m-flx m-cdh">
              <b className="m-mono m-gr">{current.path}</b>
            </div>
            <Lines
              workspaceId={workspaceId}
              session={session}
              scope={scope}
              turn={last}
              path={current.path}
            />
          </div>
        </div>
      )}
    </div>
  );
}
