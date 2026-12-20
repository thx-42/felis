import type { SidebarMember, UsageReport } from "@felis/shared";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { MemberAvatar } from "../../avatar/member-avatar.tsx";
import { LineIcon } from "../../ui/line-icon.tsx";
import { ProviderBadge } from "../kit.tsx";
import { moneyText, tokensText } from "./format.ts";
import type { ColoredProvider } from "./usage-model.ts";

type Row = {
  key: string;
  face: ReactNode;
  name: string;
  sub: string;
  tokens: number;
  cost: number | null;
  color: string;
  /** Worth this at API prices, paid by a subscription. */
  equivalent?: boolean;
};

function RankRow({ row, max }: { row: Row; max: number }) {
  const { t } = useTranslation("settings");
  return (
    <div className="grid grid-cols-[28px_minmax(0,1fr)_auto] grid-rows-[auto_auto] items-center gap-x-2.5 gap-y-1.5 rounded-[10px] px-3 py-2 hover:bg-hover">
      <span className="row-span-2 grid size-7 place-items-center">
        {row.face}
      </span>
      <span className="flex min-w-0 items-baseline gap-1.5 whitespace-nowrap">
        <span className="truncate font-medium">{row.name}</span>
        <span className="truncate text-xs text-ink-3">{row.sub}</span>
      </span>
      <span className="num text-right text-[13px]">
        {tokensText(row.tokens)}
      </span>
      <span className="h-1 overflow-hidden rounded-full bg-raised">
        <i
          className="block h-full rounded-full"
          style={{
            width: `${(row.tokens / Math.max(1, max)) * 100}%`,
            background: row.color,
          }}
        />
      </span>
      <span className="text-right text-xs whitespace-nowrap text-ink-3">
        {row.cost === null ? "—" : `≈ ${moneyText(row.cost)}`}
        {row.equivalent && row.cost !== null ? (
          <span className="ml-1 rounded-[4px] border border-line-2 px-1 text-[11px]">
            {t("usage.equivalent")}
          </span>
        ) : null}
      </span>
    </div>
  );
}

function Column({ title, rows }: { title: string; rows: Row[] }) {
  const { t } = useTranslation("settings");
  const max = Math.max(0, ...rows.map((row) => row.tokens));
  return (
    <section className="flex flex-col rounded-lg border border-line bg-surface px-1.5 pt-4 pb-2">
      <h2 className="mb-1.5 px-3 text-sm font-semibold">{title}</h2>
      {rows.length === 0 ? (
        <p className="px-3 py-2 text-[13px] text-ink-3">{t("usage.nothing")}</p>
      ) : (
        rows.map((row) => <RankRow key={row.key} row={row} max={max} />)
      )}
    </section>
  );
}

const glyph = (d: string, tone: string) => (
  <span
    className="grid size-7 place-items-center rounded-md bg-raised"
    style={{ color: tone }}
  >
    <LineIcon d={d} className="size-4" />
  </span>
);

/** The models, the agents and the people who used the most, side by side. */
/** The six models that used the most, with their provider's logo and colour. */
function modelRows(
  report: UsageReport,
  providers: ColoredProvider[],
  label: (providerId: string) => string,
): Row[] {
  return report.models.slice(0, 6).map((one) => {
    const p = providers.find((item) => item.providerId === one.providerId);
    return {
      key: `${one.providerId}/${one.model}`,
      face: p ? (
        <ProviderBadge preset={p.preset} color={p.color} size={28} />
      ) : null,
      name: one.model,
      sub: label(one.providerId),
      tokens: one.tokens,
      cost: one.cost,
      color: p?.color ?? "var(--ink-3)",
      equivalent: p?.subscription ?? false,
    };
  });
}

export function UsageRanks({
  report,
  providers,
  members,
  label,
  withPeople,
}: {
  report: UsageReport;
  providers: ColoredProvider[];
  members: SidebarMember[];
  label: (providerId: string) => string;
  withPeople: boolean;
}) {
  const { t } = useTranslation("settings");
  const member = (id: string) => members.find((one) => one.id === id);
  const models = modelRows(report, providers, label);
  const agents: Row[] = report.agents.slice(0, 6).map((one) => ({
    key: one.memberId,
    face: <MemberAvatar member={member(one.memberId)} size={28} />,
    name: member(one.memberId)?.displayName ?? t("usage.gone"),
    sub: one.topModel,
    tokens: one.tokens,
    cost: one.cost,
    color: "var(--accent)",
  }));
  if (report.subAgents.tokens > 0)
    agents.push({
      key: "sub-agents",
      face: glyph(
        "M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 19c0-3 2.7-5 6-5s6 2 6 5M16 5.5a3 3 0 0 1 0 5.5M18 14c2 .6 3 2.3 3 5",
        "var(--ink-3)",
      ),
      name: t("usage.subAgents"),
      sub: t("usage.subAgentsHint"),
      tokens: report.subAgents.tokens,
      cost: report.subAgents.cost,
      color: "var(--ink-3)",
    });
  const people: Row[] = report.people.slice(0, 6).map((one) =>
    one.memberId === null
      ? {
          key: "initiatives",
          face: glyph(
            "M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z",
            "var(--accent)",
          ),
          name: t("usage.initiatives"),
          sub: t("usage.initiativesHint"),
          tokens: one.tokens,
          cost: one.cost,
          color: "var(--accent)",
        }
      : {
          key: one.memberId,
          face: <MemberAvatar member={member(one.memberId)} size={28} />,
          name: member(one.memberId)?.displayName ?? t("usage.gone"),
          sub: member(one.memberId) ? `@${member(one.memberId)?.handle}` : "",
          tokens: one.tokens,
          cost: one.cost,
          color: "var(--ink-2)",
        },
  );
  return (
    <div
      className={`grid grid-cols-1 gap-3 md:grid-cols-2 ${withPeople ? "xl:grid-cols-3" : ""}`}
    >
      <Column title={t("usage.models")} rows={models} />
      <Column title={t("usage.agents")} rows={agents} />
      {withPeople ? <Column title={t("usage.people")} rows={people} /> : null}
    </div>
  );
}
