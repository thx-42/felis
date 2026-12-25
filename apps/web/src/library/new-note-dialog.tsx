import { notePathSchema } from "@felis/shared";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog } from "../app-views/form-dialog.tsx";
import { errorText } from "../settings/errors.ts";
import { notePath } from "./note-path.ts";

/** « New note »: its name and its folder, which together make its path. */
export function NewNoteDialog({
  folders,
  busy,
  error,
  onCreate,
  onClose,
}: {
  folders: readonly string[];
  busy: boolean;
  error: unknown;
  onCreate: (path: string) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation("rooms");
  const [name, setName] = useState("");
  const [folder, setFolder] = useState("");
  const list = useId();
  const path = notePath(folder, name);
  const valid = name.trim() !== "" && notePathSchema.safeParse(path).success;
  return (
    <FormDialog
      title={t("notes.new")}
      submitLabel={t("notes.create")}
      canSubmit={valid}
      state={{
        isPending: busy,
        error: error ? new Error(errorText(error)) : null,
      }}
      onSubmit={() => onCreate(path)}
      onClose={onClose}
    >
      <label className="label flex flex-col gap-[5px]">
        {t("notes.newName")}
        <input
          className="input"
          value={name}
          autoComplete="off"
          placeholder={t("notes.newNamePlaceholder")}
          onChange={(event) => setName(event.target.value)}
        />
      </label>
      <label className="label flex flex-col gap-[5px]">
        {t("notes.newFolder")}
        <input
          className="input"
          value={folder}
          list={list}
          autoComplete="off"
          placeholder={t("notes.newFolderPlaceholder")}
          onChange={(event) => setFolder(event.target.value)}
        />
        <datalist id={list}>
          {folders.map((entry) => (
            <option key={entry} value={entry} />
          ))}
        </datalist>
      </label>
      <p className="t3 text-xs">
        {name.trim() !== "" && !valid
          ? t("notes.invalidPath")
          : t("notes.pathPreview", { path })}
      </p>
    </FormDialog>
  );
}
