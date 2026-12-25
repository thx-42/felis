import type { ProjectSession } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import {
  useGitStatus,
  useProjectFile,
  useProjectTree,
  useSessionBranchFiles,
} from "../projects/ide/file-queries.ts";
import { errorText } from "../settings/errors.ts";

type TreeRow = {
  key: string;
  name: string;
  path: string | undefined;
  depth: number;
};

/** Folders and files in path order, each file under its folders. */
export function treeRows(files: readonly string[]): TreeRow[] {
  const seen = new Set<string>();
  const rows: TreeRow[] = [];
  for (const file of [...files].sort()) {
    const parts = file.split("/");
    let prefix = "";
    for (let index = 0; index < parts.length - 1; index += 1) {
      const name = parts[index] ?? "";
      prefix = prefix === "" ? name : `${prefix}/${name}`;
      if (seen.has(prefix)) continue;
      seen.add(prefix);
      rows.push({ key: `d:${prefix}`, name, path: undefined, depth: index });
    }
    rows.push({
      key: file,
      name: parts.at(-1) ?? file,
      path: file,
      depth: parts.length - 1,
    });
  }
  return rows;
}

function FileTree({
  files,
  modified,
  chosen,
  onChoose,
}: {
  files: readonly string[];
  modified: ReadonlySet<string>;
  chosen: string | undefined;
  onChoose: (path: string) => void;
}) {
  const { t } = useTranslation("projects");
  return (
    <div className="m-cfl m-code-filelist">
      {treeRows(files).map((row) =>
        row.path === undefined ? (
          <span
            key={row.key}
            className="m-code-folder"
            style={{ paddingLeft: `${10 + row.depth * 16}px` }}
          >
            {row.name}
          </span>
        ) : (
          <button
            key={row.key}
            type="button"
            aria-pressed={chosen === row.path}
            className={cn(chosen === row.path && "m-on")}
            style={{ paddingLeft: `${10 + row.depth * 16}px` }}
            onClick={() => onChoose(row.path ?? "")}
          >
            <span>{row.name}</span>
            {modified.has(row.path) ? (
              <em className="m-code-mdt" title={t("code.files.modified")}>
                {t("code.files.mark")}
              </em>
            ) : null}
          </button>
        ),
      )}
    </div>
  );
}

function FileBody({
  workspaceId,
  projectId,
  path,
  sessionId,
}: {
  workspaceId: string;
  projectId: string;
  path: string | undefined;
  sessionId: string | undefined;
}) {
  const { t } = useTranslation("projects");
  const file = useProjectFile(workspaceId, projectId, path, sessionId);
  return (
    <div className="m-cdl m-code-filebody">
      <div className="m-flx m-cdh">
        <b className="m-mono m-gr">{path ?? ""}</b>
      </div>
      {file.isError ? (
        <p role="alert" className="m-err m-code-pad">
          {errorText(file.error)}
        </p>
      ) : file.data === undefined ? (
        <p className="m-emp m-code-pad">{t("code.files.loading")}</p>
      ) : (
        <pre className="m-code-filelines">
          {file.data.content.split("\n").map((line, index) => (
            // A file has no stable ids: its line number is its place.
            // biome-ignore lint/suspicious/noArrayIndexKey: see above
            <span key={index} className="m-dl">
              <s>{index + 1}</s>
              <span>{line}</span>
            </span>
          ))}
        </pre>
      )}
      {file.data?.truncated === true ? (
        <p className="m-hint2 m-code-pad">{t("code.files.truncated")}</p>
      ) : null}
    </div>
  );
}

/** The project's files, the changed ones marked M, and their reading. */
export function SessionFiles({
  workspaceId,
  projectId,
  session,
}: {
  workspaceId: string;
  projectId: string;
  session: ProjectSession | undefined;
}) {
  const { t } = useTranslation("projects");
  const activeSession = session?.state === "active" ? session : undefined;
  const tree = useProjectTree(workspaceId, projectId, activeSession?.id);
  const status = useGitStatus(
    workspaceId,
    projectId,
    activeSession === undefined,
  );
  const branch = useSessionBranchFiles(workspaceId, activeSession);
  const [chosen, setChosen] = useState<string | undefined>(undefined);
  const files = tree.data?.files ?? [];
  const modified = new Set(
    activeSession === undefined
      ? (status.data?.files ?? [])
          .filter(
            (entry) =>
              entry.index !== "unmodified" || entry.worktree !== "unmodified",
          )
          .map((entry) => entry.path)
      : (branch.data?.files ?? []).map((entry) => entry.path),
  );
  const selected =
    chosen ?? files.find((path) => modified.has(path)) ?? files[0];
  if (tree.isError) {
    return (
      <p role="alert" className="m-err m-code-pad">
        {errorText(tree.error)}
      </p>
    );
  }
  if (files.length === 0) {
    return <p className="m-emp m-code-pad">{t("code.files.empty")}</p>;
  }
  return (
    <div className="m-code-files">
      <FileTree
        files={files}
        modified={modified}
        chosen={selected}
        onChoose={setChosen}
      />
      <FileBody
        workspaceId={workspaceId}
        projectId={projectId}
        path={selected}
        sessionId={activeSession?.id}
      />
    </div>
  );
}
