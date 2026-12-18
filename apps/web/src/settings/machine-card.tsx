import type { Machine } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { currentLocale } from "../i18n/i18n.ts";
import { cn } from "../lib/cn.ts";
import { Button } from "../ui/button.tsx";
import { LineIcon } from "../ui/line-icon.tsx";
import { Badge, CardFoot, CardTop, GroupHead, SetCard } from "./kit.tsx";
import { HostWays } from "./machine-host.tsx";
import { gigabytes, percent } from "./resources-model.ts";
import { VmKindIcon } from "./vm-accounts-section.tsx";
import { machineRemoval } from "./vm-hours-model.ts";

export type MachineFaceKind = Machine["kind"] | "boat" | "provider";

const kindColors: Record<MachineFaceKind, string> = {
  local: "var(--series-1)",
  ssh: "var(--series-2)",
  device: "var(--series-3)",
  boat: "var(--series-3)",
  provider: "var(--series-4)",
};

const kindIcons: Record<MachineFaceKind, string> = {
  local: "M4 4h16v6H4zM4 14h16v6H4zM7 7h.01M7 17h.01",
  ssh: "M4 5h16v14H4zM8 10l3 2-3 2M13 14h3",
  device: "M5 5h14v10H5zM3 19h18",
  boat: "M7 18a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 18 10a4 4 0 0 1-.5 8z",
  provider: "M12 3 3 8l9 5 9-5zM3 12l9 5 9-5M3 16l9 5 9-5",
};

/** The face of a machine kind: its icon on its colour. */
export function MachineFace({
  kind,
  size = 40,
}: {
  kind: MachineFaceKind;
  size?: number;
}) {
  return (
    <Badge color={kindColors[kind]} size={size}>
      <LineIcon
        d={kindIcons[kind]}
        className={size >= 40 ? "size-4" : "size-3.5"}
      />
    </Badge>
  );
}

function Meter({
  label,
  value,
  share,
  reserved,
}: {
  label: string;
  value: string;
  share: number;
  /** The part reserved to felis, as a share of the bar. */
  reserved?: number;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-baseline gap-2 text-[13px]">
        <span className="font-medium">{label}</span>
        <span className="num ml-auto">{value}</span>
      </div>
      <div
        role="img"
        aria-label={`${label} ${value}`}
        className="bar accent relative h-1.5"
      >
        <i style={{ width: `${share}%` }} />
        {reserved ? (
          <b
            aria-hidden="true"
            className="absolute inset-y-0 w-0.5 bg-ink"
            style={{ left: `${Math.min(reserved, 100)}%` }}
          />
        ) : null}
      </div>
    </div>
  );
}

function MachineMeters({ machine }: { machine: Machine }) {
  const { t } = useTranslation("settings");
  const locale = currentLocale();
  const { description, usage } = machine;
  if (description === null || usage === null) {
    return <p className="t3 relative text-sm">{t("machines.noMeasure")}</p>;
  }
  const gb = (bytes: number) =>
    t("resources.gb", { value: gigabytes(bytes, locale) });
  const pair = (used: number, total: number) =>
    t("machines.usedOf", { used: gb(used), total: gb(total) });
  return (
    <div className="relative flex flex-col gap-3">
      <Meter
        label={t("machines.cpu")}
        value={`${Math.round(usage.cpuPercent)} %`}
        share={percent(usage.cpuPercent, 100)}
      />
      <Meter
        label={t("machines.memory")}
        value={pair(usage.memoryUsedBytes, description.memoryBytes)}
        share={percent(usage.memoryUsedBytes, description.memoryBytes)}
        reserved={percent(machine.reservedMemoryBytes, description.memoryBytes)}
      />
      <Meter
        label={t("machines.disk")}
        value={pair(usage.diskUsedBytes, description.diskBytes)}
        share={percent(usage.diskUsedBytes, description.diskBytes)}
      />
    </div>
  );
}

function MachineNotes({ machine }: { machine: Machine }) {
  const { t } = useTranslation("settings");
  const locale = currentLocale();
  const { description } = machine;
  return (
    <>
      {description !== null && !description.lanIsolated ? (
        <span className="relative flex items-center gap-2 text-[13px] text-warn">
          <i aria-hidden="true" className="dot warn" />
          {t("machines.lanOpen")}
        </span>
      ) : null}
      {machine.reservedMemoryBytes > 0 ? (
        <span className="chip relative self-start">
          {t("machines.reserved", {
            memory: t("resources.gb", {
              value: gigabytes(machine.reservedMemoryBytes, locale),
            }),
          })}
        </span>
      ) : null}
    </>
  );
}

function MachineActions({
  machine,
  onInstall,
  onRemove,
}: {
  machine: Machine;
  onInstall: () => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation("settings");
  const installable = machine.kind === "ssh" && machine.state === "offline";
  const removable = machineRemoval(machine) !== "none";
  if (!installable && !removable) {
    return (
      <CardFoot>
        <i
          aria-hidden="true"
          className={cn("dot", machine.state === "online" ? "" : "off")}
        />
        <span>{t(`machines.state.${machine.state}`)}</span>
      </CardFoot>
    );
  }
  return (
    <CardFoot>
      <i
        aria-hidden="true"
        className={cn("dot", machine.state === "online" ? "" : "off")}
      />
      <span>{t(`machines.state.${machine.state}`)}</span>
      <span className="ml-auto flex items-center gap-1">
        {installable ? (
          <Button size="sm" variant="ghost" onClick={onInstall}>
            {machine.description === null
              ? t("machines.install.install")
              : t("machines.install.reinstall")}
          </Button>
        ) : null}
        {removable ? (
          <Button size="sm" variant="ghost" onClick={onRemove}>
            {t("machines.delete")}
          </Button>
        ) : null}
      </span>
    </CardFoot>
  );
}

/** One machine of the instance: its kind, state, notes and resources. */
export function MachineCard({
  machine,
  docker,
  onInstall,
  onRemove,
}: {
  machine: Machine;
  /** On the Mac app, the Mac's own Docker, shown in this Mac's card (D-289). */
  docker?: Machine | undefined;
  onInstall: () => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation(["settings", "projects"]);
  const { description } = machine;
  const color = kindColors[machine.kind];
  return (
    <SetCard tint={machine.state === "online" ? color : undefined}>
      <CardTop
        face={<MachineFace kind={machine.kind} />}
        title={docker === undefined ? machine.name : t("projects:machine.host")}
        subtitle={
          description === null
            ? undefined
            : t("machines.system", {
                os: description.os,
                arch: description.arch,
                docker:
                  docker?.description?.dockerVersion ??
                  description.dockerVersion,
                cpus: description.cpus,
              })
        }
        aside={
          docker === undefined ? (
            <span className="chip">{t(`machines.kind.${machine.kind}`)}</span>
          ) : undefined
        }
      />
      <MachineNotes machine={machine} />
      <MachineMeters machine={machine} />
      {docker === undefined ? null : (
        <HostWays device={machine} docker={docker} />
      )}
      <MachineActions
        machine={machine}
        onInstall={onInstall}
        onRemove={onRemove}
      />
    </SetCard>
  );
}

/** boat's VMs, one per project, grouped apart: they are not machines to choose. */
export function BoatMachines({ machines }: { machines: readonly Machine[] }) {
  const { t } = useTranslation("settings");
  return (
    <section className="flex flex-col">
      <GroupHead
        title={t("machines.boat.group")}
        meta={t("machines.boat.count", { count: machines.length })}
      />
      <p className="t3 mb-2 text-sm">{t("machines.boat.groupNote")}</p>
      <ul className="flex flex-col divide-y divide-line overflow-hidden rounded-lg border border-line bg-surface">
        {machines.map((machine) => (
          <li
            key={machine.id}
            className="flex min-h-[54px] items-center gap-3 px-3.5 py-2.5 text-sm"
          >
            <VmKindIcon kind="boat" />
            <span className="min-w-0 flex-1 truncate font-medium">
              {machine.name}
            </span>
            <i
              aria-hidden="true"
              className={cn("dot", machine.state === "online" ? "" : "off")}
            />
            <span className="t2">{t(`machines.state.${machine.state}`)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
