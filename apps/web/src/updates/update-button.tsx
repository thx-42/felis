import { useCallback, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { LineIcon } from "../ui/line-icon.tsx";
import { PixLoader } from "../ui/pix-loader.tsx";
import { UpdateCard, useWorkingNames } from "./update-card.tsx";
import { useUpdates } from "./use-updates.ts";

const downIcon = "M12 4v11M7 11l5 5 5-5M5 20h14";

/**
 * Shown once a version is ready, under the sidebar, or as an icon of the rail
 * where there is no sidebar. It opens what the version brings.
 */
export function UpdateButton({ narrow = false }: { narrow?: boolean }) {
  const { t } = useTranslation("updates");
  const updates = useUpdates();
  const card = useRef<HTMLElement>(null);
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const names = useWorkingNames(updates.working, updates.othersWorking);
  const { next, phase } = updates;
  if (next === null) return null;
  const waiting = phase === "waiting" && names !== "";
  return (
    <div className={narrow ? "" : "p-2 max-md:px-3"}>
      {updates.failed ? (
        <p role="alert" className="px-2 pb-2 text-danger text-xs">
          {t("error")}
        </p>
      ) : null}
      <button
        type="button"
        data-update-button
        aria-expanded={open}
        aria-label={t("label", { version: next.version })}
        title={narrow ? t("label", { version: next.version }) : undefined}
        onClick={() => setOpen(!open)}
        className={cn(
          "bg-accent-soft text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
          narrow
            ? "grid size-[42px] place-items-center rounded-md"
            : "flex min-h-11 w-full items-center gap-2.5 rounded-md border border-accent/30 px-3 text-left font-medium text-sm",
        )}
      >
        {waiting ? (
          <PixLoader />
        ) : (
          <LineIcon d={downIcon} className="size-4 flex-none" />
        )}
        {narrow ? null : waiting ? (
          <span className="truncate">{t("after", { names })}</span>
        ) : (
          <>
            {t("button")}
            <span className="mono ml-auto text-accent">{next.version}</span>
          </>
        )}
      </button>
      {open
        ? // Over everything, the phone's tab bar included.
          createPortal(
            <UpdateCard
              card={card}
              next={next}
              updates={updates}
              onClose={close}
            />,
            document.body,
          )
        : null}
    </div>
  );
}
