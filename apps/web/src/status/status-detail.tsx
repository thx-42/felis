import type { AgentSummary, HealthItem } from "@felis/shared";
import { Link } from "@tanstack/react-router";
import { useTranslation } from "react-i18next";
import { Button } from "../ui/button.tsx";
import { LineIcon } from "../ui/line-icon.tsx";
import { explainCode, shortCode } from "./codes.ts";
import {
  factLabel,
  factValue,
  formatEventTime,
  settingsSectionFor,
} from "./format.ts";
import { ItemTile } from "./item-tile.tsx";

const chatIcon = "M4 5h16v11H9l-5 4z";

function Facts({ item }: { item: HealthItem }) {
  const { t } = useTranslation("status");
  if (item.facts.length === 0) return null;
  return (
    <dl className="grid grid-cols-[repeat(auto-fill,minmax(150px,1fr))] gap-x-[18px] gap-y-2.5">
      {item.facts.map((fact) => (
        <div
          key={`${fact.key}:${fact.value}`}
          className="flex min-w-0 flex-col gap-0.5"
        >
          <dt className="text-xs text-ink-3">{factLabel(t, fact.key)}</dt>
          <dd className="text-sm font-medium break-words">
            {factValue(t, fact.key, fact.value)}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function RecentEvents({ events }: { events: HealthItem["recent"] }) {
  const { t, i18n } = useTranslation("status");
  if (events.length === 0) return null;
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs font-semibold text-ink-3">
        {t("detail.recent")}
      </span>
      <div className="rounded-[10px] border border-line bg-bg py-1.5">
        {events.map((event) => (
          <div
            key={`${event.at}:${event.code}`}
            className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 px-3 py-1.5 text-[13px]"
          >
            <span className="mono text-xs text-ink-3">
              {formatEventTime(event.at, i18n.language)}
            </span>
            <span>{shortCode(t, event.code)}</span>
          </div>
        ))}
      </div>
    </div>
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
  const className = "btn btn-sm no-underline";
  if (section === "machines") {
    return (
      <Link
        to="/settings"
        search={{ section: "machines" }}
        className={className}
      >
        {t("detail.openSettings")}
      </Link>
    );
  }
  return (
    <Link
      to="/w/$workspaceId/settings"
      params={{ workspaceId }}
      search={{ section }}
      className={className}
    >
      {t("detail.openSettings")}
    </Link>
  );
}

/** What sits under a problem row: who it is, then what is wrong and what to do. */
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
  return (
    <div className="status-detail flex flex-col gap-3.5 px-3.5 pb-4 pt-0.5">
      <div className="flex flex-col gap-3 rounded-xl border border-line bg-bg p-3.5">
        <div className="flex items-center gap-3">
          <ItemTile item={item} size={40} />
          <b className="text-[17px] font-semibold tracking-[-0.01em]">
            {item.name}
          </b>
        </div>
        <Facts item={item} />
      </div>
      <h3 className="text-xs font-semibold text-ink-3">
        {t(item.status === "err" ? "detail.problem" : "detail.watch")}
      </h3>
      <p className="text-sm leading-relaxed text-ink">
        {explainCode(t, item.code)}
      </p>
      <RecentEvents events={item.recent} />
      <div className="flex flex-wrap gap-2">
        {agent === undefined ? null : (
          <Button
            variant="secondary"
            size="sm"
            disabled={asking}
            onClick={() => onAsk(item)}
          >
            <LineIcon d={chatIcon} className="size-4" />
            {t("detail.ask", { name: agent.name })}
          </Button>
        )}
        <SettingsLink workspaceId={workspaceId} group={item.group} />
      </div>
    </div>
  );
}
