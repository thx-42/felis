import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";

/**
 * While a call waits, the input stays folded behind « explain ». Once shown
 * (opened, or a draft was there) it stays: erasing a draft must not close it.
 */
export function RefusalToggle({
  children,
  ready,
}: {
  children: ReactNode;
  ready: boolean;
}) {
  const [open, setOpen] = useState(ready);
  const { t } = useTranslation("chat");
  if (ready && !open) setOpen(true);
  return (
    <div
      data-collapsed={!open && !ready}
      className="flex flex-wrap items-center justify-between gap-1 rounded-md bg-surface/60 px-1"
    >
      <button
        type="button"
        hidden={ready}
        aria-expanded={open}
        className="min-h-11 rounded-sm px-2 text-[13px] text-ink-2 hover:bg-hover hover:text-ink"
        onClick={() => setOpen(!open)}
      >
        {t("composer.explain")}
      </button>
      {children}
    </div>
  );
}
