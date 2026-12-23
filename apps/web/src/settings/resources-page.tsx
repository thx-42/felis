import type { Project, VmUsage } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { currentLocale } from "../i18n/i18n.ts";
import { IconTile, Pill } from "../kit/bits.tsx";
import { Row } from "../kit/row.tsx";
import { icons } from "../manage/icons.ts";
import { useMachineNames } from "../projects/machine-name.ts";
import { SizeLine } from "../projects/project-card.tsx";
import { useMachines, useProjects } from "../projects/queries.ts";
import { errorText } from "./errors.ts";
import { EmptyState, GroupHead } from "./kit.tsx";
import { useWorkspaceLimits } from "./limits-queries.ts";
import { ResourceLimits } from "./resources-limits.tsx";
import {
  gigabytes,
  limitedTotals,
  type ResourceTotals,
  workspaceResources,
} from "./resources-model.ts";
import { hoursText } from "./vm-hours-model.ts";
import { useVmUsage } from "./vm-queries.ts";

const tones = {
  running: "good",
  starting: "plain",
  stopping: "plain",
  stopped: "plain",
  archived: "plain",
  error: "ask",
} as const satisfies Record<Project["state"], string>;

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
    <div className="m-pan">
      <div className="m-ust">
        <span>
          <b>
            {on.projects} / {all.projects}
          </b>
          {t("resources.tiles.projects")}
        </span>
        <span>
          <b>
            {on.cpus} / {all.cpus}
          </b>
          {t("resources.tiles.cpus")}
        </span>
        <span>
          <b>
            {gigabytes(on.memoryBytes, locale)} / {gb(all.memoryBytes)}
          </b>
          {t("resources.tiles.memory")}
        </span>
        <span>
          <b>
            {gigabytes(on.diskBytes, locale)} / {gb(all.diskBytes)}
          </b>
          {t("resources.tiles.disk")}
        </span>
        {showVm ? (
          <span>
            <b>
              {t("resources.hours", { value: hoursText(vm.hours, locale) })}
              {vm.cap === null
                ? null
                : ` / ${t("resources.hours", { value: vm.cap })}`}
            </b>
            {t("resources.tiles.vmHours")}
          </span>
        ) : null}
      </div>
    </div>
  );
}

function ProjectsTable({ projects }: { projects: readonly Project[] }) {
  const { t } = useTranslation(["settings", "projects"]);
  const machines = useMachines().data ?? [];
  const names = useMachineNames();
  const sizeName = (project: Project) =>
    project.size === "custom"
      ? t("settings:resources.custom")
      : t(`projects:form.sizes.${project.size}`);
  return (
    <div className="m-box">
      {projects.map((project) => (
        <Row
          key={project.id}
          lead={<IconTile name="code" />}
          title={project.name}
          text={
            <>
              {names.line(
                machines.find((machine) => machine.id === project.machineId),
              )}{" "}
              · {sizeName(project)} · <SizeLine project={project} />
            </>
          }
          aside={
            <Pill tone={tones[project.state]}>
              {t(`projects:state.${project.state}`)}
            </Pill>
          }
        />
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
      <p role="alert" className="m-err">
        {errorText(projects.error)}
      </p>
    );
  }
  const list = projects.data?.projects ?? [];
  const { on, all } = limitedTotals(workspaceResources(list), limits.data);
  return (
    <div>
      <Tiles on={on} all={all} vm={vm} />
      <section>
        <GroupHead title={t("resources.projects")} />
        {list.length === 0 && !projects.isPending ? (
          <EmptyState icon={icons.resources} text={t("resources.empty")} />
        ) : (
          <ProjectsTable projects={list} />
        )}
      </section>
      {limits.data === undefined ? null : (
        <ResourceLimits
          workspaceId={workspaceId}
          view={limits.data}
          usage={{
            cpus: on.cpus,
            memoryBytes: on.memoryBytes,
            vmHours: vm?.hours,
          }}
        />
      )}
    </div>
  );
}
