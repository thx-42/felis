import type { DevtoolsLive as LiveSnapshot } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { currentLocale } from "../i18n/i18n.ts";
import { LiveRunCard } from "./devtools-live-flow.tsx";
import { agentHandle } from "./live-model.ts";
import { useNow } from "./use-live.ts";
import { formatClock } from "./use-trace.ts";

function EmptyState({ last }: { last: LiveSnapshot["last"] | null }) {
  const { t } = useTranslation("devtools");
  const locale = currentLocale();
  const time = last === null ? "" : formatClock(last.endedAt, locale);
  return (
    <div className="m-dlv">
      <div className="m-pan m-live-empty">
        <p className="m-phs">{t("live.empty")}</p>
        <p className="m-hint2" style={{ textAlign: "left" }}>
          {t("live.emptyHint")}
        </p>
        {last === null ? null : (
          <p className="m-live-last">
            {t("live.last", {
              agent: agentHandle(last.agent),
              step: last.step,
              time,
              title: last.title,
            })}
          </p>
        )}
      </div>
    </div>
  );
}

export function DevtoolsLive({
  live,
  failed,
  threadId,
  onOpenHistory,
}: {
  live: LiveSnapshot | undefined;
  failed: boolean;
  threadId: string;
  onOpenHistory: () => void;
}) {
  const { t } = useTranslation("devtools");
  const now = useNow();
  const runs = live?.runs ?? [];
  return (
    <div className="m-live">
      {failed ? (
        <p role="alert" className="m-live-err">
          {t("live.error")}
        </p>
      ) : null}
      {runs.length === 0 ? (
        <EmptyState last={live?.last ?? null} />
      ) : (
        <div className="m-dlv">
          {runs.map((run) => (
            <LiveRunCard
              key={run.runId}
              run={run}
              now={now}
              threadId={threadId}
              onOpenHistory={onOpenHistory}
            />
          ))}
        </div>
      )}
    </div>
  );
}
