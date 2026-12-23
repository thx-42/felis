import { useMutation } from "@tanstack/react-query";
import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { IconTile } from "../kit/bits.tsx";
import { Icon, type IconName } from "../kit/icon.tsx";
import { RowButton } from "../kit/row.tsx";
import { Sheet } from "../kit/sheet.tsx";
import { DictateButton } from "../voice/dictate-button.tsx";
import type { useDictation } from "../voice/use-dictation.ts";

export function DictationError({ message }: { message: string | undefined }) {
  if (message === undefined) return null;
  return (
    <p role="alert" className="m-err">
      {message}
    </p>
  );
}

/** At the end of the field: the microphone, then the arrow once there is something to send. */
export function SendOrSpeak({
  dictation,
  ready,
}: {
  dictation: ReturnType<typeof useDictation>;
  ready: boolean;
}) {
  const { t } = useTranslation("chat");
  const speaks = dictation.available && !(ready && dictation.state === "idle");
  return (
    <>
      {speaks ? (
        <DictateButton
          state={dictation.state}
          seconds={dictation.seconds}
          onToggle={dictation.toggle}
        />
      ) : null}
      {ready || !speaks ? (
        <button
          type="submit"
          className="m-send"
          aria-label={t("composer.send")}
          disabled={!ready}
        >
          <Icon name="up" />
        </button>
      ) : null}
    </>
  );
}

type PlusProps = {
  /** Absent where files are not offered. */
  onPick: ((files: File[]) => void) | undefined;
  /** Absent where no thread can be opened. */
  onTemporary: (() => Promise<void>) | undefined;
  /** Starts the message for the person: a command, a note to name. */
  onWrite: (text: string) => void;
};

/** A photo, a file, or something already in the space. */
function Attach({
  onPick,
  onNote,
}: {
  onPick: (files: File[]) => void;
  onNote: () => void;
}) {
  const { t } = useTranslation("chat");
  const photo = useRef<HTMLInputElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const input = (ref: typeof photo, accept?: string) => (
    <input
      ref={ref}
      type="file"
      multiple
      hidden
      accept={accept}
      onChange={(event) => onPick([...(event.target.files ?? [])])}
    />
  );
  return (
    <div className="m-box">
      {input(photo, "image/*")}
      {input(file)}
      <Entry
        icon="cam"
        title={t("plus.photo")}
        onClick={() => photo.current?.click()}
      />
      <Entry
        icon="file"
        title={t("plus.file")}
        onClick={() => file.current?.click()}
      />
      <Entry icon="note" title={t("plus.note")} onClick={onNote} />
    </div>
  );
}

function PlusSheet({
  onPick,
  onTemporary,
  onWrite,
  onClose,
}: PlusProps & { onClose: () => void }) {
  const { t } = useTranslation("chat");
  const temporary = useMutation({
    mutationFn: async () => onTemporary?.(),
    onSuccess: onClose,
  });
  const write = (text: string) => {
    onClose();
    onWrite(text);
  };
  return (
    <Sheet title={t("plus.title")} onClose={onClose}>
      {onPick === undefined ? null : (
        <Attach
          onPick={(files) => {
            onPick(files);
            onClose();
          }}
          onNote={() => write("#")}
        />
      )}
      {onTemporary === undefined ? null : (
        <div className="m-box">
          <Entry
            icon="flag"
            title={t("plus.goal")}
            text={t("plus.goalHint")}
            onClick={() => write("/goal ")}
          />
          <Entry
            icon="list"
            title={t("plus.plan")}
            text={t("plus.planHint")}
            onClick={() => write("/plan ")}
          />
          <Entry
            icon="lock"
            title={t("info.temporary")}
            text={t("info.temporaryHint")}
            onClick={() => temporary.mutate()}
          />
        </div>
      )}
      {temporary.error ? (
        <p role="alert" className="m-err">
          {temporary.error.message}
        </p>
      ) : null}
      <p className="m-note text-center">{t("plus.slash")}</p>
    </Sheet>
  );
}

function Entry({
  icon,
  ...row
}: {
  icon: IconName;
  title: string;
  text?: string;
  onClick: () => void;
}) {
  return <RowButton chevron={false} lead={<IconTile name={icon} />} {...row} />;
}

/** What else can go with a message, or be asked of the agent. */
export function PlusButton(props: PlusProps) {
  const { t } = useTranslation("chat");
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="m-round"
        aria-label={t("composer.attach")}
        title={t("composer.attachTitle")}
        aria-haspopup="dialog"
        onClick={() => setOpen(true)}
      >
        <Icon name="plus" />
      </button>
      {open ? <PlusSheet {...props} onClose={() => setOpen(false)} /> : null}
    </>
  );
}
