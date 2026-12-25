import type { AgentSummary, HealthItem } from "@felis/shared";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { explainCode, shortCode } from "./codes.ts";
import {
  factLabel,
  factValue,
  formatEventTime,
  settingsSectionFor,
} from "./format.ts";

function Facts({ item }: { item: HealthItem }) {
  const { t } = useTranslation("status");
  if (item.facts.length === 0) return null;
  return (
    <>
      {item.facts.map((fact) => (
        <div key={`${fact.key}:${fact.value}`} className="m-row">
          <span className="m-tx">{factLabel(t, fact.key)}</span>
          <span className="m-val">{factValue(t, fact.key, fact.value)}</span>
        </div>
      ))}
    </>
  );
}

function RecentEvents({ events }: { events: HealthItem["recent"] }) {
  const { t, i18n } = useTranslation("status");
  if (events.length === 0) return null;
  return (
    <>
      <div className="m-row">
        <span className="m-tx">{t("detail.recent")}</span>
      </div>
      {events.map((event) => (
        <div key={`${event.at}:${event.code}`} className="m-row">
          <span className="m-tx">
            {formatEventTime(event.at, i18n.language)}
          </span>
          <span className="m-val">{shortCode(t, event.code)}</span>
        </div>
      ))}
    </>
  );
}

function SettingsLink({
  workspaceId,
  group,
}: {
  workspaceId: string;
  group: HealthItem["group"];
}) {
  const { t } = useTranslation("status");
  const section = settingsSectionFor(group);
  const className = "m-bt m-sm";
  return (
    <div className="m-row">
      <span className="m-tx">{t("detail.settings")}</span>
      {section === "machines" ? (
        <Link
          to="/settings"
          search={{ section: "machines" }}
          className={className}
        >
          {t("detail.openSettings")}
        </Link>
      ) : (
        <Link
          to="/w/$workspaceId/settings"
          params={{ workspaceId }}
          search={{ section }}
          className={className}
        >
          {t("detail.openSettings")}
        </Link>
      )}
    </div>
  );
}

/** What sits under a service row: its facts, what went wrong, and what to do. */
export function StatusDetail({
  item,
  workspaceId,
  agent,
  asking,
  onAsk,
}: {
  item: HealthItem;
  workspaceId: string;
  agent: AgentSummary | undefined;
  asking: boolean;
  onAsk: (item: HealthItem) => void;
}) {
  const { t } = useTranslation("status");
  const problem = item.status === "err" || item.status === "warn";
  return (
    <>
      <Facts item={item} />
      {problem || item.code !== null ? (
        <div className="m-row m-sts-problem">
          <span className="m-tx">
            {t(item.status === "err" ? "detail.problem" : "detail.watch")}
            <p>{explainCode(t, item.code)}</p>
          </span>
        </div>
      ) : null}
      <RecentEvents events={item.recent} />
      {agent === undefined ? null : (
        <div className="m-row">
          <span className="m-tx">
            {t("detail.ask", { name: agent.name })}
            <p>{t("detail.askText")}</p>
          </span>
          <button
            type="button"
            className="m-bt m-sm"
            disabled={asking}
            onClick={() => onAsk(item)}
          >
            {t("detail.askAction")}
          </button>
        </div>
      )}
      <SettingsLink workspaceId={workspaceId} group={item.group} />
    </>
  );
}
