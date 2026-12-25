import type {
  ChosenFolder,
  CreateProject,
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

const dropIcon = "M12 4v10M8 10l4 4 4-4M4 19h16";

type FolderInput = {
  mac: ThisMac & { machineId: string };
  workspaceId: string | undefined;
  bridge: FelisDesktop;
  createProject: (body: CreateProject) => Promise<Project>;
  deleteProject: (projectId: string) => Promise<void>;
  startProject: (projectId: string) => Promise<void>;
  onChanged: (mac: ThisMac) => void;
  onOpenProject: (projectId: string) => void;
};

/** Makes the project, attaches the folder to it, then opens its code space. */
async function openFolder(
  input: FolderInput,
  picked: PickedFolder | null,
): Promise<string | null> {
  if (picked === null || input.workspaceId === undefined) return null;
  let project: Project;
  try {
    project = await input.createProject({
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
      await input.deleteProject(project.id);
    } catch (failure) {
      return errorText(failure);
    }
    return i18n.t("settings:mac.folders.attachFailed");
  }
  // Opened means running: the code space shows its terminal at once. A failed
  // start stays on this page, where the folder is listed and can be opened.
  try {
    await input.startProject(project.id);
  } catch (failure) {
    return errorText(failure);
  }
  input.onOpenProject(project.id);
  return null;
}

function useFolderActions(input: FolderInput) {
  const { t } = useTranslation("settings");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const confide = async (picked: PickedFolder | null) => {
    const message = await openFolder(input, picked);
    if (message !== null) setError(message);
  };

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
      await input.deleteProject(folder.projectId);
      input.onChanged(await input.bridge.forgetFolder(folder.projectId));
    } catch {
      setError(t("mac.folders.removeFailed"));
    }
  };

  return { error, busy, pick, drop, show, forget };
}

function FolderRow({
  folder,
  onOpen,
  onShow,
  onForget,
}: {
  folder: ChosenFolder;
  onOpen: () => void;
  onShow: () => void;
  onForget: () => void;
}) {
  const { t } = useTranslation("settings");
  return (
    <li className="flex min-h-[54px] flex-wrap items-center gap-[8px] px-[13px] py-[8px]">
      <RowIcon>
        <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />
      </RowIcon>
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="truncate font-semibold text-sm">{folder.name}</span>
        <span className="mono truncate text-ink-3 text-xs">{folder.path}</span>
      </div>
      <span className="chip text-warn">{t("mac.folders.notIsolated")}</span>
      <Button size="sm" variant="ghost" onClick={onOpen}>
        {t("mac.folders.openCode")}
      </Button>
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
      className="flex min-h-[54px] w-full items-center justify-center gap-2 rounded-lg border border-line-2 border-dashed px-[13px] text-ink-3 text-sm hover:bg-surface"
    >
      <LineIcon d={dropIcon} className="size-4" />
      {label}
    </button>
  );
}

/** The folders given to agents, and the ways to give another one. */
export function ThisMacFolders(input: FolderInput) {
  const { t } = useTranslation("settings");
  const { error, busy, pick, drop, show, forget } = useFolderActions(input);
  return (
    <section>
      <GroupHead
        title={t("mac.folders.title")}
        action={
          <Button size="sm" variant="ghost" onClick={pick} disabled={busy}>
            {t("mac.folders.open")}
          </Button>
        }
      />
      {error === null ? null : (
        <p role="alert" className="m-err">
          {error}
        </p>
      )}
      <ul className="flex flex-col divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
        {input.mac.folders.map((folder) => (
          <FolderRow
            key={folder.projectId}
            folder={folder}
            onOpen={() => input.onOpenProject(folder.projectId)}
            onShow={() => show(folder.projectId)}
            onForget={() => void forget(folder)}
          />
        ))}
        {input.mac.folders.length === 0 ? (
          <li className="t3 px-[13px] py-[13px] text-sm">
            {t("mac.folders.empty")}
          </li>
        ) : null}
      </ul>
      <div className="mt-[8px]">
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
