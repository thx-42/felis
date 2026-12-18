import type { Machine } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { currentLocale } from "../i18n/i18n.ts";
import { cn } from "../lib/cn.ts";
import { Button } from "../ui/button.tsx";
import { AddMachineDialog } from "./add-machine-dialog.tsx";
import { InstallMachineDialog } from "./add-machine-install.tsx";
import { errorText } from "./errors.ts";
import { foldHost, HostWays } from "./machine-host.tsx";
import { RemoveMachineDialog } from "./machine-remove-dialog.tsx";
import { useAdminHostDeviceId, useMachineList } from "./machines-queries.ts";
import { gigabytes, percent } from "./resources-model.ts";
import { Section } from "./section.tsx";
import { VmKindIcon } from "./vm-accounts-section.tsx";
import { machineRemoval } from "./vm-hours-model.ts";
import { splitMachines } from "./vm-model.ts";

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
    <div>
      <div className="mb-2.5 flex items-baseline justify-between">
        <span className="eyebrow">{label}</span>
        <span className="num text-sm">{value}</span>
      </div>
      <div
        role="img"
        aria-label={`${label} ${value}`}
        className="bar accent relative h-2"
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
    return <p className="t3 text-sm">{t("machines.noMeasure")}</p>;
  }
  const gb = (bytes: number) =>
    t("resources.gb", { value: gigabytes(bytes, locale) });
  const pair = (used: number, total: number) =>
    t("machines.usedOf", { used: gb(used), total: gb(total) });
  return (
    <div className="grid grid-cols-1 gap-x-9 gap-y-5 md:grid-cols-3">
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

function MachineCard({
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
  const locale = currentLocale();
  return (
    <article className="card flex flex-col gap-5 px-[22px] pb-[18px] pt-5">
      <div className="flex flex-wrap items-center gap-3">
        <h3 className="h2">
          {docker === undefined ? machine.name : t("projects:machine.host")}
        </h3>
        {docker === undefined ? (
          <span className="chip">{t(`machines.kind.${machine.kind}`)}</span>
        ) : null}
        <span className="flex items-center gap-2 text-sm">
          <i className={cn("dot", machine.state === "online" ? "" : "off")} />
          {t(`machines.state.${machine.state}`)}
        </span>
        <span className="flex-1" />
        {description !== null && !description.lanIsolated ? (
          <span className="flex items-center gap-2 text-sm text-warn">
            <i className="dot warn" />
            {t("machines.lanOpen")}
          </span>
        ) : null}
        {machine.reservedMemoryBytes > 0 ? (
          <span className="chip">
            {t("machines.reserved", {
              memory: t("resources.gb", {
                value: gigabytes(machine.reservedMemoryBytes, locale),
              }),
            })}
          </span>
        ) : null}
        {machine.kind === "ssh" && machine.state === "offline" ? (
          <Button size="sm" variant="ghost" onClick={onInstall}>
            {description === null
              ? t("machines.install.install")
              : t("machines.install.reinstall")}
          </Button>
        ) : null}
        {machineRemoval(machine) === "none" ? null : (
          <Button size="sm" variant="ghost" onClick={onRemove}>
            {t("machines.delete")}
          </Button>
        )}
      </div>
      {description === null ? null : (
        <p className="t3 text-sm">
          {t("machines.system", {
            os: description.os,
            arch: description.arch,
            docker:
              docker?.description?.dockerVersion ?? description.dockerVersion,
            cpus: description.cpus,
          })}
        </p>
      )}
      <MachineMeters machine={machine} />
      {docker === undefined ? null : (
        <HostWays device={machine} docker={docker} />
      )}
    </article>
  );
}

/** boat's VMs, one per project, grouped apart: they are not machines to choose. */
function BoatMachines({ machines }: { machines: readonly Machine[] }) {
  const { t } = useTranslation("settings");
  return (
    <article className="card flex flex-col gap-3 px-[22px] pt-4 pb-4">
      <div className="flex items-center gap-3">
        <VmKindIcon kind="boat" />
        <h3 className="h2">{t("machines.boat.group")}</h3>
        <span className="chip">
          {t("machines.boat.count", { count: machines.length })}
        </span>
      </div>
      <p className="t3 text-sm">{t("machines.boat.groupNote")}</p>
      <ul className="flex flex-col">
        {machines.map((machine) => (
          <li
            key={machine.id}
            className="flex min-h-9 items-center gap-3 text-sm"
          >
            <span className="flex-1 truncate">{machine.name}</span>
            <i className={cn("dot", machine.state === "online" ? "" : "off")} />
            <span className="t2">{t(`machines.state.${machine.state}`)}</span>
          </li>
        ))}
      </ul>
    </article>
  );
}

/** « Server and machines »: what each machine has and uses (administrators only). */
export function MachinesPage() {
  const { t } = useTranslation("settings");
  const machines = useMachineList();
  const [adding, setAdding] = useState(false);
  const [installing, setInstalling] = useState<Machine | null>(null);
  const [removing, setRemoving] = useState<Machine | null>(null);
  const { shared: listed, boat } = splitMachines(machines.data ?? []);
  const host = useAdminHostDeviceId();
  const { machines: shared, docker } = foldHost(listed, host);
  return (
    <div className="flex flex-col gap-6">
      <h2 className="h1">{t("sections.machines")}</h2>
      <Section
        title={t("machines.list")}
        action={
          <Button
            size="sm"
            variant="ghost"
            data-glow="machines"
            onClick={() => setAdding(true)}
          >
            {t("machines.add")}
          </Button>
        }
      >
        {machines.isError ? (
          <p role="alert" className="text-sm text-danger">
            {errorText(machines.error)}
          </p>
        ) : machines.data === null ? (
          <p className="t3 text-sm">{t("machines.forbidden")}</p>
        ) : (
          <div className="flex flex-col gap-3.5">
            {shared.map((machine) => (
              <MachineCard
                key={machine.id}
                machine={machine}
                docker={machine.id === host ? docker : undefined}
                onInstall={() => setInstalling(machine)}
                onRemove={() => setRemoving(machine)}
              />
            ))}
            {boat.length === 0 ? null : <BoatMachines machines={boat} />}
          </div>
        )}
      </Section>
      {adding ? <AddMachineDialog onClose={() => setAdding(false)} /> : null}
      {installing === null ? null : (
        <InstallMachineDialog
          machineId={installing.id}
          title={t("machines.install.title", { name: installing.name })}
          onClose={() => setInstalling(null)}
        />
      )}
      {removing === null ? null : (
        <RemoveMachineDialog
          machine={removing}
          onClose={() => setRemoving(null)}
        />
      )}
    </div>
  );
}
