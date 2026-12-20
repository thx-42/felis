import { useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import {
  type FaceChoice,
  FaceFields,
  lookOf,
} from "../app-views/face-choice.tsx";
import { FormDialog } from "../app-views/form-dialog.tsx";
import { icons } from "../manage/icons.ts";
import { LineIcon } from "../ui/line-icon.tsx";
import { WorkspaceFace } from "../ui/workspace-face.tsx";

/** The new workspace's tile; a click chooses what stands for it. */
export function FacePicker({
  name,
  face,
  onChange,
}: {
  name: string;
  face: FaceChoice;
  onChange: (face: FaceChoice) => void;
}) {
  const { t } = useTranslation("rooms");
  const [draft, setDraft] = useState<FaceChoice>();
  const photo = face.kind === "image" ? face.photo : undefined;
  const [url, setUrl] = useState<string>();
  return (
    <div className="flex-none">
      <button
        type="button"
        aria-label={t("face.title")}
        onClick={() => setDraft(face)}
        title={t("face.title")}
        className="group relative grid size-[62px] place-items-center rounded-lg bg-raised text-2xl font-semibold hover:bg-hover"
        style={{ boxShadow: `inset 0 0 0 1.5px ${face.color}` }}
      >
        <span className="absolute inset-0 grid place-items-center overflow-hidden rounded-lg">
          <WorkspaceFace
            workspace={{ name, ...lookOf(face), avatarUrl: photo && url }}
          />
        </span>
        <span
          aria-hidden="true"
          className="absolute -bottom-1.5 -right-1.5 grid size-6 place-items-center rounded-full border border-line-2 bg-surface text-ink-2 group-hover:text-ink"
        >
          <LineIcon d={icons.edit} className="size-3.5" />
        </span>
      </button>
      {draft === undefined
        ? null
        : createPortal(
            // Out of the creation form: a form inside a form reloads the page.
            <div onSubmit={(event) => event.stopPropagation()}>
              <FormDialog
                large
                title={t("face.title")}
                submitLabel={t("face.use")}
                state={{ isPending: false, error: null }}
                onSubmit={() => {
                  if (url) URL.revokeObjectURL(url);
                  setUrl(draft.photo && URL.createObjectURL(draft.photo.file));
                  onChange(draft);
                  setDraft(undefined);
                }}
                onClose={() => setDraft(undefined)}
              >
                <FaceFields name={name} choice={draft} onChange={setDraft} />
              </FormDialog>
            </div>,
            document.body,
          )}
    </div>
  );
}
