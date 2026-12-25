import {
  type ActivityKind,
  activityKinds,
  activityPeriodSchema,
  activityPeriods,
  type SidebarMember,
} from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Box } from "../kit/bits.tsx";
import { Chips } from "../kit/controls.tsx";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";
import { Select, type SelectOption } from "../ui/select.tsx";
import { ActivityLine, groupByDay } from "./activity-line.tsx";
import {
  type ActivityFilters,
  activityExportPath,
  emptyActivityFilters,
  useActivity,
} from "./activity-queries.ts";
import { SettingsPane } from "./frame.tsx";
import type { People } from "./queries.ts";

type FilterPatch = Partial<ActivityFilters>;

function KindFilter({
  value,
  onChange,
}: {
  value: ActivityKind | undefined;
  onChange: (kind: ActivityKind | undefined) => void;
}) {
  const { t } = useTranslation("manage");
  return (
    <Chips
      className="m-stch"
      label={t("activity.kindLabel")}
      value={value ?? "all"}
      options={(["all", ...activityKinds] as const).map((id) => ({
        id,
        label: id === "all" ? t("activity.all") : t(`activity.kind.${id}`),
      }))}
      onChange={(id) => onChange(id === "all" ? undefined : id)}
    />
  );
}

function MemberSelect({
  label,
  allLabel,
  value,
  members,
  onChange,
}: {
  label: string;
  allLabel: string;
  value: string | undefined;
  members: SidebarMember[];
  onChange: (id: string | undefined) => void;
}) {
  const options: SelectOption[] = [
    { id: "all", label: allLabel },
    ...members.map((member) => ({ id: member.id, label: member.displayName })),
  ];
  return (
    <Select
      label={label}
      value={value ?? "all"}
      options={options}
      onChange={(id) => onChange(id === "all" ? undefined : id)}
      className="flex-1 md:max-w-[200px]"
    />
  );
}

function FiltersBar({
  people,
  filters,
  onChange,
}: {
  people: People;
  filters: ActivityFilters;
  onChange: (patch: FilterPatch) => void;
}) {
  const { t } = useTranslation("manage");
  const agents = people.members.filter((member) => member.kind === "agent");
  const humans = people.members.filter((member) => member.kind === "human");
  const periods: SelectOption[] = activityPeriods.map((period) => ({
    id: period,
    label: t(`activity.period.${period}`),
  }));
  return (
    <>
      <KindFilter
        value={filters.kind}
        onChange={(kind) => onChange({ kind })}
      />
      <div className="flex flex-wrap items-center gap-2">
        <MemberSelect
          label={t("activity.agentLabel")}
          allLabel={t("activity.allAgents")}
          value={filters.agent}
          members={agents}
          onChange={(agent) => onChange({ agent })}
        />
        <MemberSelect
          label={t("activity.personLabel")}
          allLabel={t("activity.allPeople")}
          value={filters.person}
          members={humans}
          onChange={(person) => onChange({ person })}
        />
        <Select
          label={t("activity.periodLabel")}
          value={filters.period}
          options={periods}
          onChange={(id) =>
            onChange({ period: activityPeriodSchema.parse(id) })
          }
          className="flex-1 md:max-w-[200px]"
        />
      </div>
    </>
  );
}

function ExportLinks({
  workspaceId,
  filters,
}: {
  workspaceId: string;
  filters: ActivityFilters;
}) {
  const { t } = useTranslation("manage");
  return (
    <div className="m-flx justify-center">
      {(["csv", "json"] as const).map((format) => (
        <a
          key={format}
          href={activityExportPath(workspaceId, format, filters)}
          download
          className="btn btn-sm no-underline"
        >
          {t(format === "csv" ? "activity.exportCsv" : "activity.exportJson")}
        </a>
      ))}
    </div>
  );
}

/** Workspace Settings › Activity log: what agents did, newest first. */
export function ActivityPage({
  workspaceId,
  people,
  onBack,
}: {
  workspaceId: string;
  people: People;
  onBack: () => void;
}) {
  const { t } = useTranslation(["manage", "common"]);
  const [filters, setFilters] = useState<ActivityFilters>(emptyActivityFilters);
  const query = useActivity(workspaceId, filters);
  const items = query.data?.pages.flatMap((page) => page.items) ?? [];
  const groups = groupByDay(items, t);
  const change = (patch: FilterPatch) =>
    setFilters((was) => ({ ...was, ...patch }));
  return (
    <SettingsPane title={t("manage:sections.activity")} onBack={onBack}>
      <p className="m-shp">{t("manage:activity.intro")}</p>
      <FiltersBar people={people} filters={filters} onChange={change} />
      {query.isError ? (
        <p role="alert" className="m-err">
          {errorText(query.error)}
        </p>
      ) : null}
      {query.isPending ? <p className="m-none">{t("common:loading")}</p> : null}
      {query.isSuccess && items.length === 0 ? (
        <p className="m-none">{t("manage:activity.empty")}</p>
      ) : null}
      {groups.map((group) => (
        <Box key={group.key} title={group.label}>
          {group.items.map((item) => (
            <ActivityLine key={item.id} item={item} people={people} />
          ))}
        </Box>
      ))}
      {query.hasNextPage ? (
        <div>
          <Button
            size="sm"
            disabled={query.isFetchingNextPage}
            onClick={() => void query.fetchNextPage()}
          >
            {t("manage:activity.loadMore")}
          </Button>
        </div>
      ) : null}
      <ExportLinks workspaceId={workspaceId} filters={filters} />
    </SettingsPane>
  );
}
