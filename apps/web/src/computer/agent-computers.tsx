import type { ComputerStatus } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { Box, IconTile } from "../kit/bits.tsx";
import { Switch } from "../kit/controls.tsx";
import { Row } from "../kit/row.tsx";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";
import { useComputerRight } from "./queries.ts";

type Computer = ComputerStatus["computers"][number];

/** The computers of the workspace, ticked for those this agent may use. */
function AgentComputers({
  agentName,
  computers,
  busy,
  onAllow,
}: {
  agentName: string;
  computers: readonly Computer[];
  busy: boolean;
  onAllow: (computerId: string, allowed: boolean) => void;
}) {
  const { t } = useTranslation("computer");
  const label = (computer: Computer) =>
    computer.name ?? t("computers.number", { number: computer.number });
  const none = computers.every((computer) => !computer.allowed);
  return (
    <section>
      <h3 className="m-sub">{t("agent.legend", { name: agentName })}</h3>
      <Box>
        {computers.map((computer) => (
          <Row
            key={computer.id}
            lead={<IconTile name="screen" />}
            title={label(computer)}
            aside={
              <Switch
                label={label(computer)}
                checked={computer.allowed}
                disabled={busy}
                onChange={(on) => onAllow(computer.id, on)}
              />
            }
          />
        ))}
      </Box>
      {none ? (
        <p className="m-none">{t("agent.none", { name: agentName })}</p>
      ) : null}
    </section>
  );
}

/** Which computers it has; a workspace without any gets its first here. */
export function ComputerRights({
  agentId,
  agentName,
  status,
  busy,
  onFirst,
}: {
  agentId: string;
  agentName: string;
  status: ComputerStatus;
  busy: boolean;
  onFirst: () => void;
}) {
  const { t } = useTranslation("computer");
  const right = useComputerRight();
  if (status.computers.length === 0) {
    return (
      <Box>
        <Row
          lead={<IconTile name="screen" />}
          title={t("agent.none", { name: agentName })}
          aside={
            <Button size="sm" disabled={busy} onClick={onFirst}>
              {t("agent.first")}
            </Button>
          }
        />
      </Box>
    );
  }
  return (
    <>
      <AgentComputers
        agentName={agentName}
        computers={status.computers}
        busy={busy || right.isPending}
        onAllow={(computerId, allowed) =>
          right.mutate({ computerId, agentId, allowed })
        }
      />
      {right.error ? (
        <p role="alert" className="m-err">
          {errorText(right.error)}
        </p>
      ) : null}
    </>
  );
}
