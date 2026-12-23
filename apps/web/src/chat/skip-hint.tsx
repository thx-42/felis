import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { isComposing } from "../lib/composing.ts";
import { Button } from "../ui/button.tsx";
import { CloseIcon } from "../ui/close-icon.tsx";

/** A question waits: × or Escape passes it, and the agent is told. */
export function SkipHint({ onSkip }: { onSkip: () => Promise<void> }) {
  const { t } = useTranslation("chat");
  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (
        event.key === "Escape" &&
        !event.defaultPrevented &&
        !isComposing(event)
      )
        void onSkip();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onSkip]);
  return (
    <div className="flex items-center justify-between gap-2 text-xs text-ink-3">
      <span>{t("composer.skipHint")}</span>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={t("composer.skip")}
        title={t("composer.skipTitle")}
        onClick={() => void onSkip()}
      >
        <CloseIcon size={14} />
      </Button>
    </div>
  );
}
