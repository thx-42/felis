import { useBlocker } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { Button } from "./button.tsx";

/**
 * As on Discord: a bar slides up when something is not saved yet, with
 * a reset and a save button. Leaving is refused while it shows:
 * the bar flashes instead. `stays` says which moves keep the draft.
 */
export function UnsavedBar({
  dirty,
  saving,
  error,
  blocked = false,
  onReset,
  onSave,
  stays = () => false,
  nudge = 0,
}: {
  dirty: boolean;
  saving: boolean;
  error?: string | undefined;
  /** True while a rule is broken: saving is refused. */
  blocked?: boolean;
  onReset: () => void;
  onSave: () => void;
  stays?: (next: { pathname: string; search: unknown }) => boolean;
  /** Counts refused ways out that are not moves, such as closing a sheet. */
  nudge?: number;
}) {
  const { t } = useTranslation();
  const [nudges, setNudges] = useState(0);
  useBlocker({
    shouldBlockFn: ({ next }) => {
      if (!dirty || stays(next)) return false;
      setNudges((count) => count + 1);
      return true;
    },
    enableBeforeUnload: () => dirty,
  });
  if (!dirty) return null;
  const refused = nudges + nudge;
  const nudged = refused > 0;
  return (
    <div className="pointer-events-none sticky bottom-2 z-20 mt-auto flex justify-center px-2 pt-[21px] md:bottom-4">
      <div
        key={refused}
        role="status"
        className={cn(
          "pointer-events-auto flex w-full max-w-3xl flex-col gap-2 rounded-lg border bg-raised p-[13px] text-ink shadow-soft sm:flex-row sm:items-center sm:gap-[13px] sm:px-[13px]",
          nudged ? "animate-[nudge_300ms] border-danger" : "border-line-2",
        )}
      >
        <p
          className={cn(
            "flex-1 text-center text-sm font-medium sm:text-left",
            (nudged || error !== undefined) && "text-danger",
          )}
        >
          {error ?? t(nudged ? "unsaved.nudge" : "unsaved.notice")}
        </p>
        <div className="grid grid-cols-[auto_minmax(0,1fr)] gap-2 sm:flex">
          <Button variant="ghost" onClick={onReset} disabled={saving}>
            {t("unsaved.reset")}
          </Button>
          <Button onClick={onSave} disabled={saving || blocked}>
            {t(saving ? "unsaved.saving" : "unsaved.save")}
          </Button>
        </div>
      </div>
    </div>
  );
}
