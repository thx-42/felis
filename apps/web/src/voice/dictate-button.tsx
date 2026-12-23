import { useTranslation } from "react-i18next";
import { Icon } from "../kit/icon.tsx";
import type { DictationState } from "./use-dictation.ts";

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
  const label = listening ? t("dictation.send") : t("dictation.start");
  return (
    <>
      {state === "idle" ? null : (
        <span className="m-lstn">
          {listening ? (
            <>
              <span className="m-n2">{clock(seconds)}</span>
              <span className="min-w-0 truncate">{t("dictation.hint")}</span>
            </>
          ) : (
            <span>{t("dictation.transcribing")}</span>
          )}
        </span>
      )}
      <button
        type="button"
        aria-label={label}
        title={label}
        aria-pressed={listening}
        disabled={state === "transcribing"}
        onClick={onToggle}
        className={listening ? "m-mic m-on" : "m-mic"}
      >
        <Icon name="mic" />
      </button>
    </>
  );
}
