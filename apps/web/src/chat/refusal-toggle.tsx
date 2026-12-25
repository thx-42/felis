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
    <div data-collapsed={!open && !ready} className="m-refline">
      <button
        type="button"
        hidden={ready}
        aria-expanded={open}
        className="m-skp"
        onClick={() => setOpen(!open)}
      >
        {t("composer.explain")}
      </button>
      {children}
    </div>
  );
}
