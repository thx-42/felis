import type { Machine } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { Pill } from "../kit/bits.tsx";
import { Row } from "../kit/row.tsx";

/** On the Mac app, « Ce serveur » is the Mac's own Docker: it joins the linked Mac's card (D-289). */
export function foldHost(
  machines: readonly Machine[],
  host: string | null,
): { machines: Machine[]; docker: Machine | undefined } {
  const device =
    host === null ? undefined : machines.find((entry) => entry.id === host);
  const docker = machines.find((entry) => entry.kind === "local");
  if (device === undefined || docker === undefined) {
    return { machines: [...machines], docker: undefined };
  }
  return {
    machines: machines.filter((entry) => entry !== docker),
    docker,
  };
}

/** The two ways to work on this Mac, and whether each answers. */
export function HostWays({
  device,
  docker,
}: {
  device: Machine;
  docker: Machine;
}) {
  const { t } = useTranslation(["settings", "projects"]);
  const ways = [
    { key: "docker", label: t("projects:machine.hostDocker"), of: docker },
    { key: "folders", label: t("projects:machine.hostFolders"), of: device },
  ];
  return (
    <ul className="flex flex-col border-t border-line pt-[13px]">
      {ways.map(({ key, label, of }) => (
        <li key={key} data-way={key}>
          <Row
            title={label}
            aside={
              <Pill tone={of.state === "online" ? "good" : "plain"}>
                {t(`settings:machines.state.${of.state}`)}
              </Pill>
            }
          />
        </li>
      ))}
    </ul>
  );
}
