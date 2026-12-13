import { useNavigate } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog } from "../app-views/form-dialog.tsx";
import { cn } from "../lib/cn.ts";
import { useMe } from "../onboarding/queries.ts";

export const machineKinds = ["device", "ssh", "boat", "provider"] as const;
export type MachineKind = (typeof machineKinds)[number];

function KindIcon({ kind }: { kind: MachineKind }) {
  if (kind === "provider") return null;
  return (
    <svg
      width="15"
      height="15"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {kind === "device" ? (
        <path d="M4 6h16v10H4zM2 19h20" />
      ) : kind === "boat" ? (
        <path d="M7 18a4.5 4.5 0 0 1-.6-8.96A6 6 0 0 1 18 10a4 4 0 0 1-.5 8z" />
      ) : (
        <>
          <rect x="3" y="4" width="18" height="6" rx="2" />
          <rect x="3" y="14" width="18" height="6" rx="2" />
          <path d="M7 7h.01M7 17h.01" />
        </>
      )}
    </svg>
  );
}

/** The board's tiles: this computer, an SSH server, boat.dev, another provider. */
export function MachineKindTabs({
  value,
  onChange,
}: {
  value: MachineKind;
  onChange: (kind: MachineKind) => void;
}) {
  const { t } = useTranslation("settings");
  return (
    <fieldset className="seg self-start" aria-label={t("machines.kinds.label")}>
      {machineKinds.map((kind) => (
        <button
          key={kind}
          type="button"
          aria-pressed={kind === value}
          className={cn(kind === value && "on")}
          onClick={() => onChange(kind)}
        >
          <KindIcon kind={kind} />
          {t(`machines.kinds.${kind}`)}
        </button>
      ))}
    </fieldset>
  );
}

/** boat.dev gives each project its own VM: it is chosen when a project is created. */
export function BoatMachineDialog({
  tabs,
  onClose,
}: {
  tabs: ReactNode;
  onClose: () => void;
}) {
  const { t } = useTranslation("settings");
  const navigate = useNavigate();
  const workspaceId = useMe().data?.workspaces[0]?.id;
  return (
    <FormDialog
      wide
      title={t("machines.wizard.title")}
      submitLabel={t("machines.boat.newProject")}
      canSubmit={workspaceId !== undefined}
      state={{ isPending: false, error: null }}
      onSubmit={() => {
        if (workspaceId === undefined) return;
        onClose();
        void navigate({
          to: "/w/$workspaceId/code",
          params: { workspaceId },
        });
      }}
      onClose={onClose}
    >
      {tabs}
      <p className="text-sm">{t("machines.boat.perProject")}</p>
      <p className="t3 text-sm">{t("machines.boat.howTo")}</p>
    </FormDialog>
  );
}
