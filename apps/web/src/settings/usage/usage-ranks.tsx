import type { SidebarMember, UsageReport } from "@felis/shared";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { MemberAvatar } from "../../avatar/member-avatar.tsx";
import { Box } from "../../kit/bits.tsx";
import { Icon, type IconName } from "../../kit/icon.tsx";
import { Row } from "../../kit/row.tsx";
import { Badge, GaugeBars, ProviderBadge } from "../kit.tsx";
import { moneyText, tokensText } from "./format.ts";
import type { ColoredProvider } from "./usage-model.ts";

type Rank = {
  key: string;
  face: ReactNode;
  name: string;
  sub: string;
  tokens: number;
  cost: number | null;
  /** Worth this at API prices, paid by a subscription. */
  equivalent?: boolean;
};

function RankRow({ row, max }: { row: Rank; max: number }) {
  const { t } = useTranslation("settings");
  return (
    <Row
      lead={row.face}
      title={row.name}
      text={[
        row.sub,
        row.cost === null ? null : `≈ ${moneyText(row.cost)}`,
        row.equivalent && row.cost !== null ? t("usage.equivalent") : null,
      ]
        .filter(Boolean)
        .join(" · ")}
      aside={
        <>
          <GaugeBars ratio={row.tokens / Math.max(1, max)} calm />
          <b className="m-gv">{tokensText(row.tokens)}</b>
        </>
      }
    />
  );
}

function Column({ title, rows }: { title: string; rows: Rank[] }) {
  const { t } = useTranslation("settings");
  const max = Math.max(0, ...rows.map((row) => row.tokens));
  return (
    <Box title={title}>
      {rows.length === 0 ? (
        <p className="m-none">{t("usage.nothing")}</p>
      ) : (
        rows.map((row) => <RankRow key={row.key} row={row} max={max} />)
      )}
    </Box>
  );
}

const glyph = (name: IconName) => (
  <Badge>
    <Icon name={name} />
  </Badge>
);

/** The six models that used the most, with their provider's logo and colour. */
function modelRows(
  report: UsageReport,
  providers: ColoredProvider[],
  label: (providerId: string) => string,
): Rank[] {
  return report.models.slice(0, 6).map((one) => {
    const p = providers.find((item) => item.providerId === one.providerId);
    return {
      key: `${one.providerId}/${one.model}`,
      face: p ? <ProviderBadge preset={p.preset} /> : null,
      name: one.model,
      sub: label(one.providerId),
      tokens: one.tokens,
      cost: one.cost,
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
  const agents: Rank[] = report.agents.slice(0, 6).map((one) => ({
    key: one.memberId,
    face: <MemberAvatar member={member(one.memberId)} size={34} />,
    name: member(one.memberId)?.displayName ?? t("usage.gone"),
    sub: one.topModel,
    tokens: one.tokens,
    cost: one.cost,
  }));
  if (report.subAgents.tokens > 0)
    agents.push({
      key: "sub-agents",
      face: glyph("team"),
      name: t("usage.subAgents"),
      sub: t("usage.subAgentsHint"),
      tokens: report.subAgents.tokens,
      cost: report.subAgents.cost,
    });
  const people: Rank[] = report.people.slice(0, 6).map((one) =>
    one.memberId === null
      ? {
          key: "initiatives",
          face: glyph("bolt"),
          name: t("usage.initiatives"),
          sub: t("usage.initiativesHint"),
          tokens: one.tokens,
          cost: one.cost,
        }
      : {
          key: one.memberId,
          face: <MemberAvatar member={member(one.memberId)} size={34} />,
          name: member(one.memberId)?.displayName ?? t("usage.gone"),
          sub: member(one.memberId) ? `@${member(one.memberId)?.handle}` : "",
          tokens: one.tokens,
          cost: one.cost,
        },
  );
  return (
    <>
      <Column title={t("usage.models")} rows={models} />
      <Column title={t("usage.agents")} rows={agents} />
      {withPeople ? <Column title={t("usage.people")} rows={people} /> : null}
    </>
  );
}
