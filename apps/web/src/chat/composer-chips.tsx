import { useTranslation } from "react-i18next";
import { CloseIcon } from "../ui/close-icon.tsx";
import type { InboxChip } from "./composer-inbox.ts";

/** The labelled notes beside the message: a pointed element, a comment on a line. */
export function ComposerChips({
  chips,
  onRemove,
}: {
  chips: readonly InboxChip[];
  onRemove: (index: number) => void;
}) {
  const { t } = useTranslation("chat");
  if (chips.length === 0) return null;
  return (
    <ul className="flex flex-wrap gap-1.5">
      {chips.map((chip, index) => (
        <li
          // A note has no id and may repeat: its place is its identity.
          // biome-ignore lint/suspicious/noArrayIndexKey: see above
          key={index}
          className="chip h-7 gap-1.5 border-accent/40 bg-accent-soft pr-1 text-[12px]"
        >
          <span className="mono max-w-[260px] truncate">{chip.label}</span>
          <button
            type="button"
            className="icon-btn size-5"
            aria-label={t("chips.remove", { label: chip.label })}
            onClick={() => onRemove(index)}
          >
            <CloseIcon size={12} />
          </button>
        </li>
      ))}
    </ul>
  );
}
