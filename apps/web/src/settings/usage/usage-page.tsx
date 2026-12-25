import type { UsageRange } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useSidebar } from "../../app-views/queries.ts";
import { Tabs } from "../../kit/controls.tsx";
import { SettingsPane } from "../../manage/frame.tsx";
import { icons } from "../../manage/icons.ts";
import { providerBrand } from "../../models/provider-brand.ts";
import { errorText } from "../errors.ts";
import { EmptyState } from "../kit.tsx";
import { useUsageReport } from "./queries.ts";
import { UsageHeat, UsageNotes } from "./usage-heat.tsx";
import { UsageHero } from "./usage-hero.tsx";
import { orderedProviders } from "./usage-model.ts";
import { UsageRanks } from "./usage-ranks.tsx";
import { UsageTiles } from "./usage-tiles.tsx";

const ranges: UsageRange[] = ["7d", "30d", "month", "year"];

function RangeSwitch({
  range,
  onChange,
}: {
  range: UsageRange;
  onChange: (range: UsageRange) => void;
}) {
  const { t } = useTranslation("settings");
  return (
    <Tabs
      label={t("usage.range")}
      value={range}
      options={ranges.map((id) => ({ id, label: t(`usage.ranges.${id}`) }))}
      onChange={onChange}
    />
  );
}

function Report({
  workspaceId,
  range,
  personal,
}: {
  workspaceId: string;
  range: UsageRange;
  personal: boolean;
}) {
  const { t } = useTranslation(["settings", "common"]);
  const report = useUsageReport(workspaceId, range);
  const members = useSidebar(workspaceId).data?.members ?? [];
  if (report.isError)
    return (
      <p role="alert" className="m-err">
        {errorText(report.error)}
      </p>
    );
  if (!report.data) return <p className="m-none">{t("common:loading")}</p>;
  const data = report.data;
  if (data.providers.length === 0)
    return <EmptyState icon={icons.providers} text={t("usage.empty")} />;
  const providers = orderedProviders(data);
  const label = (id: string) => {
    const one = providers.find((p) => p.providerId === id);
    if (!one) return "";
    const brand = providerBrand(one.preset).label;
    return brand === one.name || one.name === one.preset ? brand : one.name;
  };
  return (
    <>
      <UsageTiles report={data} />
      <UsageHero report={data} providers={providers} label={label} />
      <UsageRanks
        report={data}
        providers={providers}
        members={members}
        label={label}
        withPeople={!personal}
      />
      <UsageHeat report={data} />
      <UsageNotes report={data} label={label} />
      <p className="m-hint2">{t("usage.prices")}</p>
    </>
  );
}

/** What the models of a space used, and what it is worth (D-287). */
export function UsagePage({
  workspaceId,
  personal = false,
  onBack,
}: {
  workspaceId: string;
  personal?: boolean;
  onBack: () => void;
}) {
  const { t } = useTranslation("settings");
  const [range, setRange] = useState<UsageRange>("month");
  return (
    <SettingsPane
      title={t("providerTabs.usage")}
      onBack={onBack}
      tabs={<RangeSwitch range={range} onChange={setRange} />}
    >
      <Report workspaceId={workspaceId} range={range} personal={personal} />
    </SettingsPane>
  );
}
