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

/** Every group of services, worst first, each in its own box. */
export function StatusGroups({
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
  const { t } = useTranslation("status");
  return (
    <>
      {groupOrder.map((group) => {
        const grouped = items.filter((item) => item.group === group);
        if (grouped.length === 0) return null;
        return (
          <section key={group} className="flex flex-col">
            <h3 className="m-sub">{t(`groups.${group}`)}</h3>
            <div className="m-box">
              {sortItems(grouped).map((item) => (
                <StatusRow
                  key={item.id}
                  item={item}
                  workspaceId={workspaceId}
                  open={openId === item.id}
                  onToggle={() =>
                    onToggle(openId === item.id ? undefined : item.id)
                  }
                  agent={agent}
                  asking={asking}
                  onAsk={onAsk}
                />
              ))}
            </div>
          </section>
        );
      })}
    </>
  );
}
