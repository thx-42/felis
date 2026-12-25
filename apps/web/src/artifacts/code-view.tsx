import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { errorText } from "../settings/errors.ts";
import { CodeEditor } from "./code-editor.tsx";
import { CodeFiles } from "./code-files.tsx";
import { type ChangedFile, changedFiles } from "./file-changes.ts";
import {
  type ArtifactView,
  useArtifactFiles,
  useSaveFiles,
} from "./queries.ts";
import type { Drafts } from "./use-drafts.ts";

/** Over the code: the file, its changes, and what is not saved yet. */
function CodeBar({
  file,
  writable,
  changes,
  onChanges,
  dirty,
  save,
  onSave,
  onCancel,
}: {
  file: ChangedFile;
  writable: boolean;
  changes: boolean;
  onChanges: (changes: boolean) => void;
  dirty: boolean;
  save: { isPending: boolean; error: Error | null };
  onSave: () => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation("artifacts");
  return (
    <header className="m-cdbar">
      <b>{file.path}</b>
      {writable ? null : <small>{t("code.readOnly")}</small>}
      {save.error && dirty ? (
        <span role="alert" className="m-err-text">
          {errorText(save.error)}
        </span>
      ) : null}
      {file.state === "changed" ? (
        <button
          type="button"
          className={changes ? "m-bt m-sm m-on" : "m-bt m-sm"}
          aria-pressed={changes}
          onClick={() => onChanges(!changes)}
        >
          {t("code.changes")}
        </button>
      ) : null}
      {dirty ? (
        <>
          <button type="button" className="m-bt m-sm" onClick={onCancel}>
            {t("code.cancel")}
          </button>
          <button
            type="button"
            className="m-bt m-go m-sm"
            disabled={save.isPending}
            onClick={onSave}
          >
            {t(save.isPending ? "code.saving" : "code.save")}
          </button>
        </>
      ) : null}
    </header>
  );
}

/** The files of the version shown, against those of the one before. */
function useChangedFiles({ artifact, version, versions }: ArtifactView) {
  const previous = versions.some((entry) => entry.number === version - 1)
    ? version - 1
    : undefined;
  const now = useArtifactFiles(artifact.id, version);
  const before = useArtifactFiles(
    artifact.id,
    previous ?? version,
    previous !== undefined,
  );
  const old = previous === undefined ? undefined : before.data?.files;
  const files = useMemo(
    () => changedFiles(now.data?.files ?? [], old),
    [now.data, old],
  );
  return {
    files,
    previous,
    error: now.error ?? before.error,
    // The counts come with the files: they never appear a moment after.
    ready: now.isSuccess && (previous === undefined || old !== undefined),
  };
}

/** Saves what was typed as a version, or gives it up. */
function useDraftActions(id: string, drafts: Drafts, onSaved: () => void) {
  const save = useSaveFiles(id);
  // Giving up hands the editor its saved text back: a new editor.
  const [round, setRound] = useState(0);
  const { draft } = drafts;
  return {
    save,
    round,
    onSave: () => {
      if (draft === undefined || save.isPending) return;
      const files = [...draft.files].map(([path, content]) => ({
        path,
        content,
      }));
      save.mutate(
        { version: draft.version, files },
        {
          onSuccess: () => {
            drafts.drop();
            onSaved();
          },
        },
      );
    },
    onCancel: () => {
      drafts.drop();
      save.reset();
      setRound(round + 1);
    },
  };
}

/** A version's code: its files and what changed in them, then the editor. */
export default function CodeView({
  view,
  drafts,
  onSaved,
}: {
  view: ArtifactView;
  drafts: Drafts;
  onSaved: () => void;
}) {
  const { t } = useTranslation("artifacts");
  const { version, artifact } = view;
  const { files, previous, error, ready } = useChangedFiles(view);
  const [chosen, setChosen] = useState<string>();
  const [changes, setChanges] = useState(false);
  const { round, ...actions } = useDraftActions(artifact.id, drafts, onSaved);
  // What the last version changed first, else where the page starts.
  const file =
    files.find(({ path }) => path === chosen) ??
    files.find(({ state }) => state !== "same") ??
    files.find(({ path }) => /(^|\/)(index|app|main)\.\w+$/i.test(path)) ??
    files[0];
  if (error || !ready || file === undefined) {
    return (
      <p role={error ? "alert" : undefined} className="m-hint2 p-[21px]">
        {error ? errorText(error) : t("panel.loading")}
      </p>
    );
  }
  const latest = version === artifact.version;
  const writable = view.mayEdit && latest && file.state !== "gone";
  const typed = latest ? drafts.draft?.files : undefined;
  return (
    <div className="m-codeview">
      <CodeFiles
        files={files}
        previous={previous}
        shown={file.path}
        edited={(path) => typed?.has(path) === true}
        onOpen={setChosen}
      />
      <section className="m-cdmain">
        <CodeBar
          file={file}
          writable={writable}
          changes={changes}
          onChanges={setChanges}
          dirty={typed !== undefined}
          {...actions}
        />
        <CodeEditor
          key={`${file.path}:${version}:${round}`}
          path={file.path}
          text={typed?.get(file.path) ?? file.content}
          label={t("code.editor", { path: file.path })}
          readOnly={!writable}
          against={
            changes && file.state === "changed" ? file.before : undefined
          }
          onChange={(text) =>
            drafts.write(version, file.path, text, file.content)
          }
          onSave={actions.onSave}
        />
      </section>
    </div>
  );
}
