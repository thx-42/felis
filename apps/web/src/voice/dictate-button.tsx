import { useTranslation } from "react-i18next";
import { Button } from "../ui/button.tsx";
import type { DictationState } from "./use-dictation.ts";
import { phoneVoice } from "./voice-bridge.ts";

/** "0:09": the elapsed time, minutes then two-digit seconds. */
function clock(seconds: number): string {
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, "0")}`;
}

/** The mic beside Send, with the count and the hint while listening. */
export function DictateButton({
  state,
  seconds,
  onToggle,
}: {
  state: DictationState;
  seconds: number;
  onToggle: () => void;
}) {
  const { t } = useTranslation("chat");
  const listening = state === "listening";
  const onPhone = phoneVoice() !== undefined;
  const end = onPhone ? t("dictation.finish") : t("dictation.send");
  const label = listening ? end : t("dictation.start");
  return (
    <>
      {state === "idle" ? null : (
        <span className="flex min-w-0 items-center gap-2 text-xs text-ink-3">
          {listening ? (
            <>
              <span className="font-mono text-ink-2 tabular-nums">
                {clock(seconds)}
              </span>
              <span className="min-w-0 truncate">
                {onPhone ? t("dictation.hintPhone") : t("dictation.hint")}
              </span>
            </>
          ) : (
            <span>{t("dictation.transcribing")}</span>
          )}
        </span>
      )}
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label={label}
        title={label}
        aria-pressed={listening}
        disabled={state === "transcribing"}
        onClick={onToggle}
        className={listening ? "bg-accent-soft text-accent" : "text-ink-2"}
      >
        <svg
          viewBox="0 0 24 24"
          aria-hidden="true"
          className="size-5"
          fill="none"
          stroke="currentColor"
          strokeWidth={1.7}
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM5 11a7 7 0 0 0 14 0M12 18v3" />
        </svg>
      </Button>
    </>
  );
}
