import type { UsageRange } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useSidebar } from "../../app-views/queries.ts";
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
    <fieldset className="seg" aria-label={t("usage.range")}>
      {ranges.map((one) => (
        <button
          key={one}
          type="button"
          aria-pressed={range === one}
          className={range === one ? "on" : undefined}
          onClick={() => onChange(one)}
        >
          {t(`usage.ranges.${one}`)}
        </button>
      ))}
    </fieldset>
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
      <p role="alert" className="text-sm text-danger">
        {errorText(report.error)}
      </p>
    );
  if (!report.data)
    return <p className="text-sm text-ink-3">{t("common:loading")}</p>;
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
      <UsageHero report={data} providers={providers} label={label} />
      <UsageTiles report={data} />
      <UsageRanks
        report={data}
        providers={providers}
        members={members}
        label={label}
        withPeople={!personal}
      />
      <div className="grid grid-cols-1 gap-3 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
        <UsageHeat report={data} />
        <UsageNotes report={data} label={label} />
      </div>
      <p className="text-[13px] text-ink-3">{t("usage.prices")}</p>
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
      actions={<RangeSwitch range={range} onChange={setRange} />}
    >
      <Report workspaceId={workspaceId} range={range} personal={personal} />
    </SettingsPane>
  );
}
