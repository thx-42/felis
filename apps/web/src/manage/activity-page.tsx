import {
  type ActivityKind,
  activityKinds,
  activityPeriodSchema,
  activityPeriods,
  type SidebarMember,
} from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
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
  const kinds: (ActivityKind | undefined)[] = [undefined, ...activityKinds];
  return (
    <fieldset
      aria-label={t("activity.kindLabel")}
      className="flex flex-wrap items-center gap-1.5"
    >
      {kinds.map((kind) => {
        const active = kind === value;
        const label =
          kind === undefined ? t("activity.all") : t(`activity.kind.${kind}`);
        return (
          <button
            key={kind ?? "all"}
            type="button"
            aria-pressed={active}
            onClick={() => onChange(kind)}
            className={cn(
              "h-7 cursor-pointer rounded-full border px-3 text-[13px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
              active
                ? "border-line-2 bg-hover text-ink"
                : "border-line text-ink-2 hover:bg-hover",
            )}
          >
            {label}
          </button>
        );
      })}
    </fieldset>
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
      className="max-md:w-full md:w-auto md:min-w-[160px]"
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
          className="max-md:w-full md:w-auto md:min-w-[160px]"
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
    <div className="flex items-center gap-2">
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
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <p className="max-w-[720px] text-sm text-ink-3">
            {t("manage:activity.intro")}
          </p>
          <ExportLinks workspaceId={workspaceId} filters={filters} />
        </div>
        <FiltersBar people={people} filters={filters} onChange={change} />
        {query.isError ? (
          <p role="alert" className="text-sm text-danger">
            {errorText(query.error)}
          </p>
        ) : null}
        {query.isPending ? (
          <p className="t3 text-sm">{t("common:loading")}</p>
        ) : null}
        {query.isSuccess && items.length === 0 ? (
          <p className="t3 text-sm">{t("manage:activity.empty")}</p>
        ) : null}
        {groups.map((group) => (
          <div key={group.key} className="flex flex-col gap-1.5">
            <h2 className="mt-1 text-[13px] font-medium text-ink-3">
              {group.label}
            </h2>
            <div className="divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
              {group.items.map((item) => (
                <ActivityLine key={item.id} item={item} people={people} />
              ))}
            </div>
          </div>
        ))}
        {query.hasNextPage ? (
          <div>
            <Button
              variant="secondary"
              size="sm"
              disabled={query.isFetchingNextPage}
              onClick={() => void query.fetchNextPage()}
            >
              {t("manage:activity.loadMore")}
            </Button>
          </div>
        ) : null}
      </div>
    </SettingsPane>
  );
}
