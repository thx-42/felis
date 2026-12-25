import type { BoardColumn } from "@felis/shared";
import { type FormEvent, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "../kit/icon.tsx";

/** One thing to do, written then sent: into the first column, or the one just chosen. */
export function AddTask({
  column,
  onAdd,
  onLeave,
}: {
  column: BoardColumn | undefined;
  onAdd: (title: string) => void;
  /** Escape, or a click elsewhere: back to the first column. */
  onLeave: () => void;
}) {
  const { t } = useTranslation("rooms");
  const [title, setTitle] = useState("");
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (column) input.current?.focus();
  }, [column]);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    const next = title.trim();
    if (!next) return;
    onAdd(next);
    setTitle("");
  };
  const label = column
    ? t("board.addIn", { name: column.name })
    : t("board.add");
  return (
    <form className="m-askb mb-[13px]" onSubmit={submit}>
      <Icon name="plus" className="flex-none text-ink-2" />
      <input
        ref={input}
        aria-label={label}
        placeholder={label}
        value={title}
        maxLength={200}
        autoComplete="off"
        onChange={(event) => setTitle(event.target.value)}
        onBlur={() => (title.trim() ? undefined : onLeave())}
        onKeyDown={(event) => {
          if (event.key === "Escape") onLeave();
        }}
      />
      <button type="submit" className="m-send2" aria-label={t("board.addSend")}>
        <Icon name="up" />
      </button>
    </form>
  );
}
