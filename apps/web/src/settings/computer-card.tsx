import type { AgentSummary, WorkspaceComputer } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { MiniScreens } from "../computer/mini-screens.tsx";
import { useSeatControl, useSleepComputer } from "../computer/queries.ts";
import { computerName, memoryText } from "../computer/seat-state.ts";
import { NappingCat, SeatState } from "../computer/sleeping.tsx";
import { Pill, Pix } from "../kit/bits.tsx";
import { Row, RowButton } from "../kit/row.tsx";
import { Button } from "../ui/button.tsx";
import { LineIcon } from "../ui/line-icon.tsx";
import { errorText } from "./errors.ts";
import { Badge } from "./kit.tsx";

const computerIcon = "M5 5h14v10H5zM3 19h18";

/** The face of a computer, on its square. */
export function ComputerFace() {
  return (
    <Badge>
      <LineIcon d={computerIcon} />
    </Badge>
  );
}

function PowerState({
  computer,
  waking,
}: {
  computer: WorkspaceComputer;
  waking: boolean;
}) {
  const { t } = useTranslation("computer");
  if (waking) {
    return (
      <span className="m-val m-flx">
        <Pix />
        {t("state.waking")}
      </span>
    );
  }
  if (computer.state === "running") {
    return <Pill tone="good">{t("state.on")}</Pill>;
  }
  if (computer.state === "error") {
    return <Pill tone="ask">{t("state.error")}</Pill>;
  }
  return <Pill>{t("state.asleep")}</Pill>;
}

/** Who sits at a computer; a click shows their screen. */
function Seats({
  computer,
  agents,
  onScreen,
}: {
  computer: WorkspaceComputer;
  agents: ReadonlyMap<string, AgentSummary>;
  onScreen: (agentId: string) => void;
}) {
  const { t } = useTranslation("computer");
  if (computer.agents.length === 0) {
    return <p className="m-none">{t("computers.nobody")}</p>;
  }
  return (
    <ul>
      {computer.agents.map((agent) => (
        <li key={agent.agentId}>
          <RowButton
            lead={
              <NappingCat
                agent={agents.get(agent.agentId)}
                size={32}
                asleep={agent.activity === null}
              />
            }
            title={agents.get(agent.agentId)?.name ?? ""}
            aside={<SeatState agent={agent} />}
            onClick={() => onScreen(agent.agentId)}
          />
        </li>
      ))}
    </ul>
  );
}

/** One computer: what is on its screens, who is in it, and its few actions. */
export function ComputerCard({
  computer,
  agents,
  onScreen,
  onConfigure,
}: {
  computer: WorkspaceComputer;
  agents: ReadonlyMap<string, AgentSummary>;
  onScreen: (agentId: string) => void;
  onConfigure: () => void;
}) {
  const { t } = useTranslation("computer");
  const control = useSeatControl();
  const sleep = useSleepComputer();
  const first =
    computer.agents.find((agent) => agent.state === "working") ??
    computer.agents.find((agent) => agent.activity !== null) ??
    computer.agents[0];
  const on = computer.state === "running";
  const error = control.error ?? sleep.error;
  return (
    <div className="m-pan m-pcc">
      <MiniScreens computer={computer} agents={agents} className="h-[168px]" />
      <Row
        lead={<ComputerFace />}
        title={<h3>{computerName(computer)}</h3>}
        text={`${t("dialog.memory")} · ${memoryText(computer.memoryMb)}`}
        aside={<PowerState computer={computer} waking={control.isPending} />}
      />
      <Seats computer={computer} agents={agents} onScreen={onScreen} />
      {error ? (
        <p role="alert" className="m-err">
          {errorText(error)}
        </p>
      ) : null}
      <div className="m-flx flex-wrap">
        {on ? (
          <>
            <Button
              size="sm"
              disabled={first === undefined}
              onClick={() => first && onScreen(first.agentId)}
            >
              {t("actions.see")}
            </Button>
            <Button
              size="sm"
              disabled={sleep.isPending}
              onClick={() => sleep.mutate(computer.id)}
            >
              {t("actions.sleep")}
            </Button>
          </>
        ) : (
          <Button
            size="sm"
            disabled={first === undefined || control.isPending}
            onClick={() =>
              first &&
              control.mutate({
                computerId: computer.id,
                agentId: first.agentId,
                action: "wake",
              })
            }
          >
            {t("actions.wake")}
          </Button>
        )}
        <Button
          variant="ghost"
          size="sm"
          className="ml-auto"
          onClick={onConfigure}
        >
          {t("actions.configure")}
        </Button>
      </div>
    </div>
  );
}
