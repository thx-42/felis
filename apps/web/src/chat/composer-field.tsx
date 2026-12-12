import type { SidebarMember } from "@felis/shared";
import type { KeyboardEvent, RefObject } from "react";
import { ComposerMirror } from "./composer-mirror.tsx";
import { splitMentions } from "./mentions.tsx";
import type { useDraft } from "./use-draft.ts";

const type = "px-1.5 pb-2 text-[14.5px] leading-normal";

/** What is typed, with the face of who it names. */
export function ComposerField({
  field,
  draft,
  setCaret,
  onKeyDown,
  attach,
  members,
  label,
  placeholder,
}: {
  field: RefObject<HTMLTextAreaElement | null>;
  draft: ReturnType<typeof useDraft>;
  setCaret: (at: number) => void;
  onKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => void;
  attach: (files: File[]) => void;
  /** Who a handle can name. */
  members: readonly SidebarMember[];
  label: string;
  placeholder: string;
}) {
  const parts = splitMentions(draft.text, members);
  const named = parts.some((part) => part.member);
  return (
    <div className="relative">
      <textarea
        rows={1}
        value={draft.text}
        ref={field}
        onChange={(event) => {
          draft.setText(event.target.value);
          setCaret(event.target.selectionStart);
        }}
        onSelect={(event) => setCaret(event.currentTarget.selectionStart)}
        onKeyDown={onKeyDown}
        onPaste={(event) => attach([...event.clipboardData.files])}
        aria-label={label}
        placeholder={placeholder}
        className={`${type} block max-h-60 min-h-[26px] w-full resize-none bg-transparent caret-ink outline-none placeholder:text-ink-3 ${named ? "text-transparent" : "text-ink"}`}
      />
      {named ? (
        <ComposerMirror field={field} parts={parts} className={type} />
      ) : null}
    </div>
  );
}
