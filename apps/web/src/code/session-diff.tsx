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
  add: "bg-ok/10 text-ok",
  del: "bg-danger/10 text-danger",
  hunk: "bg-raised text-ink-3",
  context: "text-ink-2",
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
    <div className="mx-3 my-1 flex flex-col gap-1.5 rounded-md border border-line-2 bg-raised p-2 font-sans">
      <textarea
        // biome-ignore lint/a11y/noAutofocus: the person just asked to comment this line
        autoFocus
        rows={2}
        value={text}
        aria-label={t("code.diff.commentLabel", { path, line })}
        onChange={(event) => setText(event.target.value)}
        className="input min-h-14 text-[13px]"
      />
      <div className="flex justify-end gap-1.5">
        <button type="button" className="btn btn-ghost btn-sm" onClick={onDone}>
          {t("code.git.cancel")}
        </button>
        <button
          type="button"
          className="btn btn-accent btn-sm"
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
    return <p className="t3 px-3 py-2 text-sm">{t("code.diff.binary")}</p>;
  }
  return (
    <div className="mono overflow-x-auto border-t border-line py-1 text-[12px] leading-5">
      {lines.data.lines.map((line, index) => {
        const number = line.newLine ?? line.oldLine;
        return (
          // A diff has no stable ids: the order is its identity.
          // biome-ignore lint/suspicious/noArrayIndexKey: see above
          <div key={index}>
            <div
              className={cn(
                "group flex whitespace-pre px-3",
                lineClass[line.kind],
              )}
            >
              <span className="w-9 flex-none select-none pr-2 text-right text-ink-3">
                {number ?? ""}
              </span>
              <span className="w-4 flex-none select-none">
                {mark[line.kind]}
              </span>
              <span className="flex-1">{line.text}</span>
              {line.kind === "hunk" || number === null ? null : (
                <button
                  type="button"
                  className="icon-btn size-5 flex-none opacity-0 focus-visible:opacity-100 group-hover:opacity-100"
                  aria-label={t("code.diff.commentLabel", {
                    path,
                    line: number,
                  })}
                  onClick={() => setCommenting(index)}
                >
                  +
                </button>
              )}
            </div>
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
        className="btn btn-ghost btn-sm"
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
  if (!live) return <p className="t3 p-4 text-sm">{t("code.diff.over")}</p>;
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <div className="flex flex-wrap items-center gap-2 border-b border-line p-2">
        <div className="seg">
          {scopes.map((name) => (
            <button
              key={name}
              type="button"
              aria-pressed={scope === name}
              className={cn(scope === name && "on")}
              onClick={() => {
                setScope(name);
                setOpen(undefined);
              }}
            >
              {t(`code.diff.scope.${name}`)}
            </button>
          ))}
        </div>
        {scope === "turn" && last > 1 ? (
          <RestoreTurn
            workspaceId={workspaceId}
            session={session}
            turn={last - 1}
          />
        ) : null}
      </div>
      {files.length === 0 ? (
        <p className="t3 p-4 text-sm">{t("code.diff.empty")}</p>
      ) : null}
      {files.map((file) => (
        <div key={file.path} className="flex flex-col">
          <button
            type="button"
            aria-expanded={open === file.path}
            onClick={() => setOpen(open === file.path ? undefined : file.path)}
            className="flex h-8 items-center gap-2 px-3 text-left text-[13px] hover:bg-hover"
          >
            <span className="mono min-w-0 flex-1 truncate">{file.path}</span>
            <span className="num text-ok">+{file.added}</span>
            <span className="num text-danger">−{file.removed}</span>
          </button>
          {open === file.path ? (
            <Lines
              workspaceId={workspaceId}
              session={session}
              scope={scope}
              turn={last}
              path={file.path}
            />
          ) : null}
        </div>
      ))}
    </div>
  );
}
