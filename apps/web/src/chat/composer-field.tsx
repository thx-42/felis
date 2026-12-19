import type { SidebarMember } from "@felis/shared";
import { type KeyboardEvent, type RefObject, useLayoutEffect } from "react";
import { ComposerMirror } from "./composer-mirror.tsx";
import { splitMentions } from "./mentions.tsx";
import type { useDraft } from "./use-draft.ts";

const type = "px-1.5 text-base md:pointer-fine:text-[14.5px] leading-6";

/** Grows the field with its text where `field-sizing` is not supported. */
function useGrowth(field: RefObject<HTMLTextAreaElement | null>) {
  useLayoutEffect(() => {
    const node = field.current;
    if (!node || CSS.supports("field-sizing", "content")) return;
    node.style.height = "auto";
    // Empty, it keeps one line, however long the placeholder.
    if (node.value !== "") node.style.height = `${node.scrollHeight}px`;
  });
}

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
  useGrowth(field);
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
        className={`${type} field-sizing-content placeholder-shown:field-sizing-fixed block max-h-[min(30dvh,15rem)] md:max-h-60 min-h-6 placeholder-shown:truncate w-full resize-none bg-transparent caret-ink outline-none placeholder:text-ink-3 ${named ? "text-transparent" : "text-ink"}`}
      />
      {named ? (
        <ComposerMirror field={field} parts={parts} className={type} />
      ) : null}
    </div>
  );
}
