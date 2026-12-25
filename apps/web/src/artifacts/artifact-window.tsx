import { type ReactNode, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";

/**
 * An artifact open over the app (D-126): a window that takes most of the
 * screen, its conversation on the left, or the whole screen when `full`.
 * Not a top-layer `<dialog>`: the menus and popovers inside it are portals
 * that must still show above it.
 */
export function ArtifactWindow({
  title,
  full,
  chat,
  conversation,
  children,
  onClose,
}: {
  title: string;
  full: boolean;
  /** Whether the conversation stands beside it, or is folded away. */
  chat: boolean;
  conversation: ReactNode;
  children: ReactNode;
  onClose: () => void;
}) {
  const { t } = useTranslation("artifacts");
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // A menu or popover that closed on this Escape has taken it.
      if (event.key !== "Escape" || event.defaultPrevented) return;
      // Escape first belongs to what is closest: a dialog of its own, or the
      // field being written in (a comment must not be lost with the window).
      const target = event.target;
      const editing =
        target instanceof HTMLElement &&
        (target.isContentEditable ||
          target.closest("input, textarea, select") !== null);
      if (editing || document.querySelector("dialog[open]")) return;
      onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);
  return (
    <div
      className={cn(
        "fixed inset-0 z-30 flex",
        // The tab strip (min-h-11, desktop only) stays visible in full.
        full ? "md:top-11" : "md:p-[21px]",
      )}
    >
      {full ? null : (
        <button
          type="button"
          aria-label={t("window.close")}
          onClick={onClose}
          className="absolute inset-0 cursor-default bg-bg/70"
        />
      )}
      <div
        role="dialog"
        aria-modal="true"
        aria-label={t("panel.label", { title })}
        className={cn(
          "relative flex min-h-0 min-w-0 flex-1 overflow-hidden bg-panel",
          !full && "md:rounded-lg md:border md:border-line-2 md:shadow-soft",
        )}
      >
        <div
          className={cn(
            "hidden w-[340px] flex-none flex-col border-r border-line",
            chat && "lg:flex",
          )}
        >
          {conversation}
        </div>
        {children}
      </div>
    </div>
  );
}
