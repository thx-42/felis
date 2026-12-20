import type { Machine } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { AddMachineDialog } from "./add-machine-dialog.tsx";
import { InstallMachineDialog } from "./add-machine-install.tsx";
import { type MachineKind, machineKinds } from "./add-machine-kinds.tsx";
import { errorText } from "./errors.ts";
import { AddTile, cardGrid, GroupHead } from "./kit.tsx";
import { BoatMachines, MachineCard, MachineFace } from "./machine-card.tsx";
import { foldHost } from "./machine-host.tsx";
import { RemoveMachineDialog } from "./machine-remove-dialog.tsx";
import { useAdminHostDeviceId, useMachineList } from "./machines-queries.ts";
import { splitMachines } from "./vm-model.ts";

/** « Server and machines »: what each machine has and uses (administrators only). */
export function MachinesPage() {
  const { t } = useTranslation("settings");
  const machines = useMachineList();
  const [adding, setAdding] = useState<MachineKind | null>(null);
  const [installing, setInstalling] = useState<Machine | null>(null);
  const [removing, setRemoving] = useState<Machine | null>(null);
  const { shared: listed, boat } = splitMachines(machines.data ?? []);
  const host = useAdminHostDeviceId();
  const { machines: shared, docker } = foldHost(listed, host);
  return (
    <div className="flex flex-col gap-7">
      <section className="flex flex-col gap-3">
        <GroupHead
          title={t("machines.list")}
          meta={
            machines.data === undefined || machines.data === null
              ? undefined
              : shared.length + boat.length
          }
        />
        {machines.isError ? (
          <p role="alert" className="text-sm text-danger">
            {errorText(machines.error)}
          </p>
        ) : machines.data === null ? (
          <p className="t3 text-sm">{t("machines.forbidden")}</p>
        ) : (
          <>
            {shared.length === 0 ? null : (
              <div className={cardGrid}>
                {shared.map((machine) => (
                  <MachineCard
                    key={machine.id}
                    machine={machine}
                    docker={machine.id === host ? docker : undefined}
                    onInstall={() => setInstalling(machine)}
                    onRemove={() => setRemoving(machine)}
                  />
                ))}
              </div>
            )}
            {boat.length === 0 ? null : <BoatMachines machines={boat} />}
          </>
        )}
      </section>
      <section className="flex flex-col gap-3">
        <GroupHead title={t("machines.add")} />
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 xl:grid-cols-4">
          {machineKinds.map((kind, index) => (
            <AddTile
              key={kind}
              face={<MachineFace kind={kind} size={32} />}
              title={t(`machines.kinds.${kind}`)}
              hint={t(`machines.addHints.${kind}`)}
              onAdd={() => setAdding(kind)}
              glow={index === 0 ? "machines" : undefined}
            />
          ))}
        </div>
      </section>
      {adding === null ? null : (
        <AddMachineDialog
          key={adding}
          initialKind={adding}
          onClose={() => setAdding(null)}
        />
      )}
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
