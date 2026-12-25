import type { ProjectSession, SessionDiffScope } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useInbox } from "../chat/composer-inbox.ts";
import { cn } from "../lib/cn.ts";
import {
  useCheckpoints,
  useSessionDiff,
  useSessionDiffLines,
} from "./review-queries.ts";
import { RestoreTurn, TurnTimeline } from "./session-turns.tsx";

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

function DiffScopes({
  scope,
  onChange,
}: {
  scope: SessionDiffScope;
  onChange: (scope: SessionDiffScope) => void;
}) {
  const { t } = useTranslation("projects");
  return (
    <div className="m-code-diffbar">
      <fieldset className="m-sgm" aria-label={t("code.diff.scopes")}>
        {scopes.map((name) => (
          <button
            key={name}
            type="button"
            aria-pressed={scope === name}
            className={cn(scope === name && "m-on")}
            onClick={() => onChange(name)}
          >
            {t(`code.diff.scope.${name}`)}
          </button>
        ))}
      </fieldset>
    </div>
  );
}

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

type DiffFile = {
  path: string;
  added: number;
  removed: number;
};

function DiffPanes({
  workspaceId,
  session,
  scope,
  turn,
  files,
  current,
  onOpen,
}: {
  workspaceId: string;
  session: ProjectSession;
  scope: SessionDiffScope;
  turn: number;
  files: readonly DiffFile[];
  current: DiffFile;
  onOpen: (path: string) => void;
}) {
  return (
    <div className="m-cdf">
      <div className="m-cfl">
        {files.map((file) => (
          <button
            key={file.path}
            type="button"
            aria-pressed={current.path === file.path}
            className={cn(current.path === file.path && "m-on")}
            onClick={() => onOpen(file.path)}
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
          turn={turn}
          path={current.path}
        />
      </div>
    </div>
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
  const [chosenTurn, setChosenTurn] = useState<number | undefined>(undefined);
  const live = session.state === "active";
  const checkpoints = useCheckpoints(workspaceId, session, active && live);
  const list = checkpoints.data ?? [];
  const last = list.at(-1)?.n ?? 1;
  const turn =
    chosenTurn !== undefined && chosenTurn <= last ? chosenTurn : last;
  const diff = useSessionDiff(
    workspaceId,
    session,
    scope,
    turn,
    active && live,
  );
  const files = diff.data?.files ?? [];
  const current = files.find((file) => file.path === open) ?? files[0];
  if (!live) {
    return <p className="m-emp m-code-diff-msg">{t("code.diff.over")}</p>;
  }
  return (
    <div className="m-code-diff">
      <DiffScopes
        scope={scope}
        onChange={(next) => {
          setScope(next);
          setOpen(undefined);
        }}
      />
      {current === undefined ? (
        <p className="m-emp m-code-diff-msg">{t("code.diff.empty")}</p>
      ) : (
        <DiffPanes
          workspaceId={workspaceId}
          session={session}
          scope={scope}
          turn={turn}
          files={files}
          current={current}
          onOpen={setOpen}
        />
      )}
      {list.length === 0 ? null : (
        <div className="m-code-turns">
          <TurnTimeline
            checkpoints={list}
            selected={turn}
            onSelect={(n) => {
              setChosenTurn(n);
              setScope("turn");
              setOpen(undefined);
            }}
          />
          {scope === "turn" ? (
            <RestoreTurn
              workspaceId={workspaceId}
              session={session}
              turn={turn}
            />
          ) : null}
        </div>
      )}
    </div>
  );
}
