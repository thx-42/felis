import type { AgentSummary, HealthItem } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { sortItems } from "./format.ts";
import { StatusRow } from "./status-row.tsx";

const groupOrder: readonly HealthItem["group"][] = [
  "instance",
  "providers",
  "gateway",
  "sensors",
  "tools",
];

function GroupSection({
  group,
  items,
  workspaceId,
  openId,
  onToggle,
  agent,
  asking,
  onAsk,
}: {
  group: HealthItem["group"];
  items: readonly HealthItem[];
  workspaceId: string;
  openId: string | undefined;
  onToggle: (id: string | undefined) => void;
  agent: AgentSummary | undefined;
  asking: boolean;
  onAsk: (item: HealthItem) => void;
}) {
  const { t } = useTranslation("status");
  const errors = items.filter((item) => item.status === "err").length;
  const warnings = items.filter((item) => item.status === "warn").length;
  const summary =
    errors > 0
      ? t("counts.down", { count: errors })
      : warnings > 0
        ? t("counts.watch", { count: warnings })
        : String(items.length);
  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-center gap-2.5">
        <h2 className="text-sm font-semibold">{t(`groups.${group}`)}</h2>
        <span className="text-[13px] text-ink-3">{summary}</span>
      </div>
      <div className="card overflow-hidden">
        {sortItems(items).map((item) => (
          <StatusRow
            key={item.id}
            item={item}
            workspaceId={workspaceId}
            open={openId === item.id}
            onToggle={() => onToggle(openId === item.id ? undefined : item.id)}
            agent={agent}
            asking={asking}
            onAsk={onAsk}
          />
        ))}
      </div>
    </section>
  );
}

/** The groups in two columns on a computer, one under the other on a phone. */
export function GroupColumns({
  items,
  workspaceId,
  openId,
  onToggle,
  agent,
  asking,
  onAsk,
}: {
  items: readonly HealthItem[];
  workspaceId: string;
  openId: string | undefined;
  onToggle: (id: string | undefined) => void;
  agent: AgentSummary | undefined;
  asking: boolean;
  onAsk: (item: HealthItem) => void;
}) {
  const groups = groupOrder
    .map((group) => ({
      group,
      items: items.filter((item) => item.group === group),
    }))
    .filter((entry) => entry.items.length > 0);
  const left = groups.filter(
    (entry) => entry.group === "instance" || entry.group === "providers",
  );
  const right = groups.filter(
    (entry) => entry.group !== "instance" && entry.group !== "providers",
  );
  const render = (list: typeof groups) =>
    list.map((entry) => (
      <GroupSection
        key={entry.group}
        group={entry.group}
        items={entry.items}
        workspaceId={workspaceId}
        openId={openId}
        onToggle={onToggle}
        agent={agent}
        asking={asking}
        onAsk={onAsk}
      />
    ));
  return (
    <div className="grid items-start gap-[22px] lg:grid-cols-2">
      <div className="flex flex-col gap-[22px]">{render(left)}</div>
      <div className="flex flex-col gap-[22px]">{render(right)}</div>
    </div>
  );
}
