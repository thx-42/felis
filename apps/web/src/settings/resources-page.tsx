import type { Machine, Project, VmUsage } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { currentLocale } from "../i18n/i18n.ts";
import { cn } from "../lib/cn.ts";
import { SizeLine } from "../projects/project-card.tsx";
import { useMachines, useProjects } from "../projects/queries.ts";
import { errorText } from "./errors.ts";
import { useWorkspaceLimits } from "./limits-queries.ts";
import { ResourceLimits } from "./resources-limits.tsx";
import {
  gigabytes,
  limitedTotals,
  percent,
  type ResourceTotals,
  workspaceResources,
} from "./resources-model.ts";
import { Section } from "./section.tsx";
import { hoursText } from "./vm-hours-model.ts";
import { useVmUsage } from "./vm-queries.ts";

const dotClass: Record<Project["state"], string> = {
  running: "",
  starting: "busy",
  stopping: "busy",
  stopped: "off",
  archived: "off",
  error: "err",
};

function Tile({
  label,
  value,
  of,
  share,
}: {
  label: string;
  value: string;
  of: string;
  share: number;
}) {
  return (
    <div className="card px-[18px] pb-[18px] pt-4">
      <div className="eyebrow">{label}</div>
      <div className="num my-2 mb-3.5 text-[34px] leading-[1.1]">
        {value}
        <span className="t3 text-[18px] font-medium"> / {of}</span>
      </div>
      <div className="bar h-1">
        <i style={{ width: `${share}%` }} />
      </div>
    </div>
  );
}

/** The provider hours of the month, against the cap when there is one. */
function VmTile({ usage }: { usage: VmUsage }) {
  const { t } = useTranslation("settings");
  return (
    <div className="glow px-[18px] pt-4 pb-2.5">
      <div className="eyebrow relative text-ink-2">
        {t("resources.tiles.vmHours")}
      </div>
      <div className="num relative mt-2 text-[34px] leading-[1.1]">
        {t("resources.hours", {
          value: hoursText(usage.hours, currentLocale()),
        })}
        {usage.cap === null ? null : (
          <span className="text-[18px] font-medium text-ink-2">
            {" / "}
            {t("resources.hours", { value: usage.cap })}
          </span>
        )}
      </div>
    </div>
  );
}

/** What the workspace's projects that are on take, against its limits or else all its projects. */
function Tiles({
  on,
  all,
  vm,
}: {
  on: ResourceTotals;
  all: ResourceTotals;
  /** Shown once the workspace rents machines or caps their hours. */
  vm: VmUsage | undefined;
}) {
  const { t } = useTranslation("settings");
  const locale = currentLocale();
  const gb = (bytes: number) =>
    t("resources.gb", { value: gigabytes(bytes, locale) });
  const showVm =
    vm !== undefined && (vm.machines.length > 0 || vm.cap !== null);
  return (
    <div
      className={cn(
        "grid grid-cols-2 gap-3",
        showVm ? "md:grid-cols-[1fr_1fr_1fr_1fr_1.35fr]" : "md:grid-cols-4",
      )}
    >
      <Tile
        label={t("resources.tiles.projects")}
        value={String(on.projects)}
        of={String(all.projects)}
        share={percent(on.projects, all.projects)}
      />
      <Tile
        label={t("resources.tiles.cpus")}
        value={String(on.cpus)}
        of={t("resources.cores", { count: all.cpus })}
        share={percent(on.cpus, all.cpus)}
      />
      <Tile
        label={t("resources.tiles.memory")}
        value={gigabytes(on.memoryBytes, locale)}
        of={gb(all.memoryBytes)}
        share={percent(on.memoryBytes, all.memoryBytes)}
      />
      <Tile
        label={t("resources.tiles.disk")}
        value={gigabytes(on.diskBytes, locale)}
        of={gb(all.diskBytes)}
        share={percent(on.diskBytes, all.diskBytes)}
      />
      {showVm ? <VmTile usage={vm} /> : null}
    </div>
  );
}

function machineName(
  machines: readonly Machine[],
  id: string,
  local: string,
): string {
  const machine = machines.find((entry) => entry.id === id);
  return machine === undefined || machine.kind === "local"
    ? local
    : machine.name;
}

const columns = "grid-cols-[1.2fr_1.2fr_0.8fr_0.9fr_1.4fr]";

function ProjectsTable({ projects }: { projects: readonly Project[] }) {
  const { t } = useTranslation(["settings", "projects"]);
  const machines = useMachines().data ?? [];
  const sizeName = (project: Project) =>
    project.size === "custom"
      ? t("settings:resources.custom")
      : t(`projects:form.sizes.${project.size}`);
  return (
    <div className="card pb-1.5 pt-1">
      <div
        className={cn(
          "t3 grid min-h-[34px] items-center gap-x-3.5 px-[18px] text-xs font-medium",
          columns,
        )}
      >
        <span>{t("settings:resources.columns.project")}</span>
        <span>{t("settings:resources.columns.machine")}</span>
        <span>{t("settings:resources.columns.size")}</span>
        <span>{t("settings:resources.columns.state")}</span>
        <span>{t("settings:resources.columns.resources")}</span>
      </div>
      {projects.map((project) => (
        <div
          key={project.id}
          className={cn(
            "row mx-1 grid min-h-[50px] items-center gap-x-3.5 px-3.5",
            columns,
          )}
        >
          <span className="truncate font-medium">{project.name}</span>
          <span className="t2 truncate">
            {machineName(
              machines,
              project.machineId,
              t("projects:machine.local"),
            )}
          </span>
          <span className="t2">{sizeName(project)}</span>
          <span className="flex items-center gap-2">
            <i className={cn("dot", dotClass[project.state])} />
            {t(`projects:state.${project.state}`)}
          </span>
          <SizeLine project={project} />
        </div>
      ))}
    </div>
  );
}

/** « Projects and resources »: what the workspace's projects take, then each project. */
export function ResourcesPage({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation("settings");
  const projects = useProjects(workspaceId);
  const limits = useWorkspaceLimits(workspaceId);
  const vm = useVmUsage(workspaceId).data;
  if (projects.isError) {
    return (
      <p role="alert" className="text-sm text-danger">
        {errorText(projects.error)}
      </p>
    );
  }
  const list = projects.data?.projects ?? [];
  const { on, all } = limitedTotals(workspaceResources(list), limits.data);
  return (
    <div className="flex flex-col gap-6">
      <Tiles on={on} all={all} vm={vm} />
      {limits.data === undefined ? null : (
        <ResourceLimits workspaceId={workspaceId} view={limits.data} />
      )}
      <Section title={t("resources.projects")}>
        {list.length === 0 && !projects.isPending ? (
          <p className="t3 text-sm">{t("resources.empty")}</p>
        ) : (
          <ProjectsTable projects={list} />
        )}
      </Section>
    </div>
  );
}
