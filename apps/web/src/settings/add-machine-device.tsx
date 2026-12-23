import { machinePairingSchema } from "@felis/shared";
import { useMutation } from "@tanstack/react-query";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog } from "../app-views/form-dialog.tsx";
import { api } from "../lib/api.ts";
import { copyText } from "../lib/clipboard.ts";
import { useMachineList } from "./machines-queries.ts";

/** Asks the server for a one-time code, valid ten minutes (D-174). */
function usePairingCode() {
  return useMutation({
    mutationFn: () =>
      api("/api/machines/pairing", machinePairingSchema, {
        method: "POST",
        body: {},
      }),
  });
}

/**
 * « Cet ordinateur »: a command to paste in a terminal of the computer, which
 * installs felis-node there and pairs it with a code. No port to open, no
 * SSH: the computer dials felis itself (D-174).
 */
export function DeviceMachineDialog({
  tabs,
  onClose,
}: {
  tabs: ReactNode;
  onClose: () => void;
}) {
  const { t } = useTranslation("settings");
  const pairing = usePairingCode();
  const { mutate } = pairing;
  const known = useRef<Set<string> | undefined>(undefined);
  const machines = useMachineList().data;
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState<string>();
  useEffect(() => mutate(), [mutate]);
  // Machines present when the code was made are not « the one that joined ».
  if (
    known.current === undefined &&
    machines !== undefined &&
    machines !== null
  ) {
    known.current = new Set(machines.map((machine) => machine.id));
  }
  const joined = machines?.find(
    (machine) => machine.kind === "device" && !known.current?.has(machine.id),
  );
  const command =
    pairing.data === undefined
      ? ""
      : `curl -fsSL ${window.location.origin}/spawner/install.sh | sh -s -- ${pairing.data.code}`;
  return (
    <FormDialog
      wide
      title={t("machines.wizard.title")}
      submitLabel={t("machines.device.done")}
      state={{ isPending: false, error: pairing.error }}
      onSubmit={onClose}
      onClose={onClose}
      cancelLabel={t("machines.device.close")}
    >
      {tabs}
      <p className="text-sm">{t("machines.device.intro")}</p>
      <div className="flex items-center gap-2 rounded-md border border-line bg-bg p-2.5">
        <code className="mono min-w-0 flex-1 break-all text-[13px]">
          {command === "" ? t("machines.device.making") : command}
        </code>
        <button
          type="button"
          className="btn btn-sm"
          disabled={command === ""}
          onClick={() => {
            void copyText(command).then((result) => {
              if (!result.ok) {
                setCopied(false);
                setCopyError(result.error);
                return;
              }
              setCopyError(undefined);
              setCopied(true);
            });
          }}
        >
          {copied ? t("machines.device.copied") : t("machines.device.copy")}
        </button>
      </div>
      {copyError ? (
        <p role="alert" className="text-sm text-danger">
          {copyError}
        </p>
      ) : null}
      <p className="t3 text-sm">{t("machines.device.valid")}</p>
      {joined === undefined ? null : (
        <p role="status" className="text-sm text-ok">
          {t("machines.device.joined", { name: joined.name })}
        </p>
      )}
      <p className="t3 text-sm">{t("machines.device.modes")}</p>
    </FormDialog>
  );
}
