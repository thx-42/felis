import type { Machine } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { useHostDeviceId } from "./queries.ts";

type Named = {
  id: string;
  kind: Machine["kind"] | "boat";
  name: string;
};

/**
 * How a machine is called. On the Mac app, « Ce serveur » (its Docker) and
 * the linked Mac are one computer, « Ce Mac », with two ways to work (D-289).
 */
export function useMachineNames() {
  const { t } = useTranslation("projects");
  const host = useHostDeviceId();
  const onHost = (machine: Named | undefined) =>
    host !== null &&
    (machine === undefined || machine.kind === "local" || machine.id === host);
  const name = (machine: Named | undefined): string => {
    if (onHost(machine)) return t("machine.host");
    if (machine === undefined || machine.kind === "local") {
      return t("machine.local");
    }
    return machine.name;
  };
  const kind = (machine: Named): string =>
    onHost(machine)
      ? t(
          machine.kind === "local"
            ? "machine.hostDocker"
            : "machine.hostFolders",
        )
      : t(`machine.kind.${machine.kind}`);
  /** On one line: the name, and on the Mac also the way to work there. */
  const line = (machine: Named | undefined): string =>
    machine !== undefined && onHost(machine)
      ? t("machine.hostLine", { name: name(machine), kind: kind(machine) })
      : name(machine);
  return { name, kind, line };
}
