import type { AgentTalk, ThreadState } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { errorText } from "../settings/errors.ts";

/** How far the exchange went before a human must write, and the stop button. */
export function TalkInfo({
  talk,
  state,
  onStop,
  error,
}: {
  talk: AgentTalk;
  state: ThreadState | undefined;
  onStop: (runId: string) => void;
  error: Error | null;
}) {
  const { t } = useTranslation("rooms");
  const running = state?.runs.find((run) => run.status === "running");
  const { exchanges, maxExchanges } = talk;
  return (
    <aside className="m-talkinfo">
      <div className="m-pan">
        <div className="m-flx">
          <h3 className="m-gr">{t("talks.exchanges")}</h3>
          <span className="m-tag">
            {t("talks.count", { count: exchanges, max: maxExchanges })}
          </span>
        </div>
        <div
          role="progressbar"
          aria-label={t("talks.exchanges")}
          aria-valuenow={exchanges}
          aria-valuemin={0}
          aria-valuemax={maxExchanges}
          className="bar my-[13px] h-1.5"
        >
          <i
            style={{
              width: `${Math.min(100, (exchanges / maxExchanges) * 100)}%`,
            }}
          />
        </div>
        <p>{t("talks.limit", { max: maxExchanges })}</p>
        <button
          type="button"
          className="m-bt mt-[13px] w-full"
          disabled={running === undefined}
          onClick={() => running && onStop(running.id)}
        >
          {t("talks.stop")}
        </button>
        {error ? (
          <p role="alert" className="m-formerr">
            {errorText(error)}
          </p>
        ) : null}
      </div>
    </aside>
  );
}
