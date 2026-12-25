import type { Machine } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { currentLocale } from "../i18n/i18n.ts";
import { Pill } from "../kit/bits.tsx";
import { Fold } from "../kit/fold.tsx";
import { Row } from "../kit/row.tsx";
import { Button } from "../ui/button.tsx";
import { LineIcon } from "../ui/line-icon.tsx";
import { Badge, Gauge, GroupHead } from "./kit.tsx";
import { HostWays } from "./machine-host.tsx";
import { gigabytes, percent } from "./resources-model.ts";
import { VmKindIcon } from "./vm-accounts-section.tsx";
import { machineRemoval } from "./vm-hours-model.ts";

export type MachineFaceKind = Machine["kind"] | "boat" | "provider";

const kindIcons: Record<MachineFaceKind, string> = {
  local: "M4 4h16v6H4zM4 14h16v6H4zM7 7h.01M7 17h.01",
  ssh: "M4 5h16v14H4zM8 10l3 2-3 2M13 14h3",
  device: "M5 5h14v10H5zM3 19h18",
  boat: "M7 18a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 18 10a4 4 0 0 1-.5 8z",
  provider: "M12 3 3 8l9 5 9-5zM3 12l9 5 9-5M3 16l9 5 9-5",
};

/** The face of a machine kind: its icon on its square. */
export function MachineFace({ kind }: { kind: MachineFaceKind }) {
  return (
    <Badge>
      <LineIcon d={kindIcons[kind]} />
    </Badge>
  );
}

function MachineMeters({ machine }: { machine: Machine }) {
  const { t } = useTranslation("settings");
  const locale = currentLocale();
  const { description, usage } = machine;
  if (description === null || usage === null) {
    return <p className="m-none">{t("machines.noMeasure")}</p>;
  }
  const gb = (bytes: number) =>
    t("resources.gb", { value: gigabytes(bytes, locale) });
  const pair = (used: number, total: number) =>
    t("machines.usedOf", { used: gb(used), total: gb(total) });
  return (
    <>
      <Gauge
        label={t("machines.cpu")}
        figure={`${Math.round(usage.cpuPercent)} %`}
        ratio={percent(usage.cpuPercent, 100) / 100}
      />
      <Gauge
        label={t("machines.memory")}
        figure={pair(usage.memoryUsedBytes, description.memoryBytes)}
        ratio={percent(usage.memoryUsedBytes, description.memoryBytes) / 100}
        hint={
          machine.reservedMemoryBytes > 0
            ? t("machines.reserved", {
                memory: gb(machine.reservedMemoryBytes),
              })
            : undefined
        }
      />
      <Gauge
        label={t("machines.disk")}
        figure={pair(usage.diskUsedBytes, description.diskBytes)}
        ratio={percent(usage.diskUsedBytes, description.diskBytes) / 100}
      />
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
  if (!installable && !removable) return null;
  return (
    <div className="m-flx mt-[13px] justify-end">
      {installable ? (
        <Button size="sm" onClick={onInstall}>
          {machine.description === null
            ? t("machines.install.install")
            : t("machines.install.reinstall")}
        </Button>
      ) : null}
      {removable ? (
        <Button size="sm" variant="danger" onClick={onRemove}>
          {t("machines.delete")}
        </Button>
      ) : null}
    </div>
  );
}

/** One machine of the instance: its kind, state, notes and resources. */
export function MachineCard({
  machine,
  docker,
  startOpen,
  onInstall,
  onRemove,
}: {
  machine: Machine;
  /** Alone in the list, it shows what it has at once. */
  startOpen: boolean;
  /** On the Mac app, the Mac's own Docker, shown in this Mac's card (D-289). */
  docker?: Machine | undefined;
  onInstall: () => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation(["settings", "projects"]);
  const { description } = machine;
  return (
    <Fold
      lead={<MachineFace kind={machine.kind} />}
      title={docker === undefined ? machine.name : t("projects:machine.host")}
      text={
        description === null
          ? t(`machines.kind.${machine.kind}`)
          : t("machines.system", {
              os: description.os,
              arch: description.arch,
              docker:
                docker?.description?.dockerVersion ?? description.dockerVersion,
              cpus: description.cpus,
            })
      }
      aside={
        <Pill tone={machine.state === "online" ? "good" : "plain"}>
          {t(`machines.state.${machine.state}`)}
        </Pill>
      }
      startOpen={startOpen}
    >
      {description !== null && !description.lanIsolated ? (
        <p className="m-none text-warn">{t("machines.lanOpen")}</p>
      ) : null}
      <MachineMeters machine={machine} />
      {docker === undefined ? null : (
        <HostWays device={machine} docker={docker} />
      )}
      <MachineActions
        machine={machine}
        onInstall={onInstall}
        onRemove={onRemove}
      />
    </Fold>
  );
}

/** boat's VMs, one per project, grouped apart: they are not machines to choose. */
export function BoatMachines({ machines }: { machines: readonly Machine[] }) {
  const { t } = useTranslation("settings");
  return (
    <section>
      <GroupHead
        title={t("machines.boat.group")}
        meta={t("machines.boat.count", { count: machines.length })}
      />
      <div className="m-box">
        {machines.map((machine) => (
          <Row
            key={machine.id}
            lead={
              <Badge>
                <VmKindIcon kind="boat" bare />
              </Badge>
            }
            title={machine.name}
            aside={
              <Pill tone={machine.state === "online" ? "good" : "plain"}>
                {t(`machines.state.${machine.state}`)}
              </Pill>
            }
          />
        ))}
      </div>
      <p className="m-hint2">{t("machines.boat.groupNote")}</p>
    </section>
  );
}
