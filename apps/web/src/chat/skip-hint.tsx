import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { Icon } from "../kit/icon.tsx";
import { isComposing } from "../lib/composing.ts";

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
    <div className="m-rp8">
      <span className="m-gr">{t("composer.skipHint")}</span>
      <button
        type="button"
        className="m-round"
        aria-label={t("composer.skip")}
        title={t("composer.skipTitle")}
        onClick={() => void onSkip()}
      >
        <Icon name="x" />
      </button>
    </div>
  );
}
