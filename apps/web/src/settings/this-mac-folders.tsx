import type {
  ChosenFolder,
  FelisDesktop,
  PickedFolder,
  Project,
  ThisMac,
} from "@felis/shared";
import { type DragEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { projectNameOf } from "../desktop/bridge.ts";
import { i18n } from "../i18n/i18n.ts";
import { Button } from "../ui/button.tsx";
import { LineIcon } from "../ui/line-icon.tsx";
import { errorText } from "./errors.ts";
import { GroupHead } from "./kit.tsx";
import { RowIcon } from "./section.tsx";
import type { MacProjects, MacWorkspace } from "./this-mac-projects.ts";

const dropIcon = "M12 4v10M8 10l4 4 4-4M4 19h16";

type FolderInput = {
  mac: ThisMac & { machineId: string };
  bridge: FelisDesktop;
  projects: MacProjects;
  onChanged: (mac: ThisMac) => void;
};

/** Makes the project, attaches the folder to it, then opens its code space. */
async function openFolder(
  input: FolderInput,
  picked: PickedFolder,
  workspaceId: string,
): Promise<string | null> {
  const { projects } = input;
  let project: Project;
  try {
    project = await projects.createProject(workspaceId, {
      name: projectNameOf(picked.name),
      machineId: input.mac.machineId,
      source: { kind: "empty" },
      size: "small",
      idleMinutes: null,
    });
  } catch (failure) {
    return errorText(failure);
  }
  try {
    input.onChanged(await input.bridge.attachFolder(picked.ticket, project.id));
  } catch {
    // Without its folder the project is of no use: it goes, or says why not.
    try {
      await projects.deleteProject(project.id);
    } catch (failure) {
      return errorText(failure);
    }
    return i18n.t("settings:mac.folders.attachFailed");
  }
  // Opened means running: the code space shows its terminal at once. A failed
  // start stays on this page, where the folder is listed and can be opened.
  try {
    await projects.startProject(workspaceId, project.id);
  } catch (failure) {
    return errorText(failure);
  }
  projects.onOpenProject(workspaceId, project.id);
  return null;
}

/** Opens a folder at once with one workspace, else asks in which one. */
function useOpening(
  input: FolderInput,
  setError: (text: string | null) => void,
) {
  const [busy, setBusy] = useState(false);
  /** Picked, while the person says in which workspace it opens. */
  const [asking, setAsking] = useState<PickedFolder | null>(null);
  const { workspaces } = input.projects;

  const openIn = async (picked: PickedFolder, workspaceId: string) => {
    setAsking(null);
    setBusy(true);
    try {
      setError(await openFolder(input, picked, workspaceId));
    } finally {
      setBusy(false);
    }
  };

  const confide = async (picked: PickedFolder | null) => {
    const [first, second] = workspaces;
    if (picked === null || first === undefined) return;
    if (second === undefined) await openIn(picked, first.id);
    else setAsking(picked);
  };

  return {
    busy,
    setBusy,
    asking,
    openIn,
    confide,
    cancel: () => setAsking(null),
  };
}

function useFolderActions(input: FolderInput) {
  const { t } = useTranslation("settings");
  const [error, setError] = useState<string | null>(null);

  const { busy, setBusy, confide, ...opening } = useOpening(input, setError);

  const pick = async () => {
    setError(null);
    setBusy(true);
    try {
      await confide(await input.bridge.pickFolder());
    } catch {
      setError(t("mac.folders.pickFailed"));
    } finally {
      setBusy(false);
    }
  };

  const drop = (event: DragEvent<HTMLElement>) => {
    event.preventDefault();
    const file = event.dataTransfer.files[0];
    if (file === undefined) return;
    setError(null);
    setBusy(true);
    void input.bridge
      .folderOfDrop(file)
      .then(confide)
      .catch(() => setError(t("mac.folders.pickFailed")))
      .finally(() => setBusy(false));
  };

  const show = (projectId: string) => {
    setError(null);
    input.bridge
      .showFolder(projectId)
      .catch(() => setError(t("mac.folders.showFailed")));
  };

  const forget = async (folder: ChosenFolder) => {
    const question = t("mac.folders.removeConfirm", { name: folder.name });
    if (!window.confirm(question)) return;
    setError(null);
    try {
      // The project goes first, while felis-node still knows the folder.
      await input.projects.deleteProject(folder.projectId);
      input.onChanged(await input.bridge.forgetFolder(folder.projectId));
    } catch {
      setError(t("mac.folders.removeFailed"));
    }
  };

  return { error, busy, pick, drop, show, forget, ...opening };
}

/** One click on a workspace opens the folder there. */
function WorkspaceChoice({
  name,
  workspaces,
  onPick,
  onCancel,
}: {
  name: string;
  workspaces: readonly MacWorkspace[];
  onPick: (workspaceId: string) => void;
  onCancel: () => void;
}) {
  const { t } = useTranslation("settings");
  return (
    <fieldset className="mb-2.5 rounded-lg border border-line-2 bg-surface px-3.5 py-3">
      <legend className="sr-only">{t("mac.folders.where", { name })}</legend>
      <p aria-hidden="true" className="mb-2.5 font-semibold text-sm">
        {t("mac.folders.where", { name })}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        {workspaces.map((workspace) => (
          <Button
            key={workspace.id}
            size="sm"
            variant="secondary"
            onClick={() => onPick(workspace.id)}
          >
            {workspace.name}
          </Button>
        ))}
        <Button size="sm" variant="ghost" onClick={onCancel}>
          {t("mac.folders.cancel")}
        </Button>
      </div>
    </fieldset>
  );
}

function FolderRow({
  folder,
  workspace,
  onOpen,
  onShow,
  onForget,
}: {
  folder: ChosenFolder;
  /** Named when folders may be in several. */
  workspace: string | undefined;
  onOpen: (() => void) | undefined;
  onShow: () => void;
  onForget: () => void;
}) {
  const { t } = useTranslation("settings");
  return (
    <li className="flex min-h-[54px] flex-wrap items-center gap-2.5 px-3.5 py-2.5">
      <RowIcon>
        <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
      </RowIcon>
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-semibold text-sm">{folder.name}</span>
        <span className="mono truncate text-ink-3 text-xs">{folder.path}</span>
        {workspace === undefined ? null : (
          <span className="t3 truncate text-xs">{workspace}</span>
        )}
      </div>
      <span className="chip text-warn">{t("mac.folders.notIsolated")}</span>
      {onOpen === undefined ? null : (
        <Button size="sm" variant="ghost" onClick={onOpen}>
          {t("mac.folders.openCode")}
        </Button>
      )}
      <Button size="sm" variant="ghost" onClick={onShow}>
        {t("mac.folders.showInFinder")}
      </Button>
      <Button size="sm" variant="ghost" onClick={onForget}>
        {t("mac.folders.remove")}
      </Button>
    </li>
  );
}

function DropZone({
  label,
  busy,
  onDrop,
  onPick,
}: {
  label: string;
  busy: boolean;
  onDrop: (event: DragEvent<HTMLElement>) => void;
  onPick: () => Promise<void>;
}) {
  return (
    <button
      type="button"
      disabled={busy}
      onClick={() => void onPick()}
      onDragOver={(event) => event.preventDefault()}
      onDrop={onDrop}
      className="flex min-h-[54px] w-full items-center justify-center gap-2 rounded-lg border border-line-2 border-dashed px-4 text-ink-3 text-sm hover:bg-surface"
    >
      <LineIcon d={dropIcon} className="size-4" />
      {label}
    </button>
  );
}

/** The folders given to agents, and the ways to give another one. */
export function ThisMacFolders(input: FolderInput) {
  const { t } = useTranslation("settings");
  const { workspaces, workspaceOf, onOpenProject } = input.projects;
  const { error, busy, pick, drop, show, forget, asking, openIn, cancel } =
    useFolderActions(input);
  return (
    <section className="flex flex-col">
      <GroupHead
        title={t("mac.folders.title")}
        action={
          <Button size="sm" variant="ghost" onClick={pick} disabled={busy}>
            {t("mac.folders.open")}
          </Button>
        }
      />
      {error === null ? null : (
        <p role="alert" className="mb-2 text-danger text-sm">
          {error}
        </p>
      )}
      {asking === null ? null : (
        <WorkspaceChoice
          name={asking.name}
          workspaces={workspaces}
          onPick={(workspaceId) => void openIn(asking, workspaceId)}
          onCancel={cancel}
        />
      )}
      <ul className="flex flex-col divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
        {input.mac.folders.map((folder) => {
          const home = workspaceOf(folder.projectId);
          return (
            <FolderRow
              key={folder.projectId}
              folder={folder}
              workspace={workspaces.length > 1 ? home?.name : undefined}
              onOpen={home && (() => onOpenProject(home.id, folder.projectId))}
              onShow={() => show(folder.projectId)}
              onForget={() => void forget(folder)}
            />
          );
        })}
        {input.mac.folders.length === 0 ? (
          <li className="t3 px-3.5 py-3 text-sm">{t("mac.folders.empty")}</li>
        ) : null}
      </ul>
      <div className="mt-2.5">
        <DropZone
          label={t("mac.folders.drop")}
          busy={busy}
          onDrop={drop}
          onPick={pick}
        />
      </div>
    </section>
  );
}
