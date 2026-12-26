import type {
  AgentSummary,
  ComputerAgent,
  WorkspaceComputer,
} from "@felis/shared";
import { useTranslation } from "react-i18next";
import { MiniScreens } from "../computer/mini-screens.tsx";
import { useSeatControl, useSleepComputer } from "../computer/queries.ts";
import { computerName, memoryText, seatText } from "../computer/seat-state.ts";
import { NappingCat, SeatState } from "../computer/sleeping.tsx";
import { Pix } from "../kit/bits.tsx";
import { Icon } from "../kit/icon.tsx";
import { Row, RowButton } from "../kit/row.tsx";
import { cn } from "../lib/cn.ts";
import { Button } from "../ui/button.tsx";
import { LineIcon } from "../ui/line-icon.tsx";
import { errorText } from "./errors.ts";
import { GiveComputer } from "./give-computer.tsx";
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

/** Whether it runs, or what its only agent does in it, then its memory. */
function Status({
  computer,
  alone,
}: {
  computer: WorkspaceComputer;
  alone: ComputerAgent | undefined;
}) {
  const { t } = useTranslation("computer");
  const { state } = computer;
  const power =
    state === "running" ? "on" : state === "error" ? "error" : "asleep";
  const text =
    alone && state !== "error" ? seatText(alone).text : t(`state.${power}`);
  return (
    <span className={cn("m-pcst", state === "running" && "m-on")}>
      <i aria-hidden="true" />
      <span>{text}</span>
      <span>· {memoryText(computer.memoryMb)}</span>
    </span>
  );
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

/** Beside its name: wake it or put it to sleep, and its settings. */
function Controls({
  computer,
  first,
  onConfigure,
}: {
  computer: WorkspaceComputer;
  first: ComputerAgent | undefined;
  onConfigure: () => void;
}) {
  const { t } = useTranslation("computer");
  const control = useSeatControl();
  const sleep = useSleepComputer();
  const error = control.error ?? sleep.error;
  const on = computer.state === "running";
  const wake = (agentId: string) =>
    control.mutate({ computerId: computer.id, agentId, action: "wake" });
  return (
    <div className="m-pcq">
      {on ? (
        <Button
          variant="secondary"
          size="sm"
          disabled={sleep.isPending}
          onClick={() => sleep.mutate(computer.id)}
        >
          {t("actions.sleep")}
        </Button>
      ) : null}
      {!on && first ? (
        <Button
          variant="secondary"
          size="sm"
          disabled={control.isPending}
          onClick={() => wake(first.agentId)}
        >
          {control.isPending ? <Pix /> : null}
          {t("actions.wake")}
        </Button>
      ) : null}
      <button
        type="button"
        className="m-ig"
        aria-label={t("actions.configure")}
        title={t("actions.configure")}
        onClick={onConfigure}
      >
        <Icon name="gear" />
      </button>
      {error ? (
        <p role="alert" className="m-err">
          {errorText(error)}
        </p>
      ) : null}
    </div>
  );
}

/** What one does with a computer: ask its agent, and watch it work. */
function Uses({
  first,
  name,
  on,
  main,
  onWrite,
  onScreen,
}: {
  first: ComputerAgent;
  name: string;
  on: boolean;
} & Pick<CardProps, "main" | "onWrite" | "onScreen">) {
  const { t } = useTranslation("computer");
  return (
    <div className={on ? "m-two" : "m-cks"}>
      <Button variant="secondary" onClick={() => onWrite(first.agentId)}>
        {t("computers.ask", { name })}
      </Button>
      {on ? (
        <Button
          variant={main ? "accent" : "secondary"}
          onClick={() => onScreen(first.agentId)}
        >
          {t("actions.see")}
        </Button>
      ) : null}
    </div>
  );
}

type CardProps = {
  workspaceId: string;
  computer: WorkspaceComputer;
  agents: ReadonlyMap<string, AgentSummary>;
  /** The computer whose screen is the blue key of the page. */
  main: boolean;
  onWrite: (agentId: string) => void;
  onScreen: (agentId: string) => void;
  onConfigure: () => void;
};

/** One computer: who is in it, what is on its screens, and its few actions. */
export function ComputerCard({ computer, agents, ...on }: CardProps) {
  const first =
    computer.agents.find((agent) => agent.state === "working") ??
    computer.agents.find((agent) => agent.activity !== null) ??
    computer.agents[0];
  const alone = computer.agents.length === 1 ? first : undefined;
  return (
    <div className="m-pan m-pcc">
      <Row
        lead={
          alone ? (
            <NappingCat
              agent={agents.get(alone.agentId)}
              size={34}
              asleep={alone.activity === null}
            />
          ) : (
            <ComputerFace />
          )
        }
        title={<h3>{computerName(computer)}</h3>}
        text={<Status computer={computer} alone={alone} />}
        aside={
          <Controls
            computer={computer}
            first={first}
            onConfigure={on.onConfigure}
          />
        }
      />
      {first ? (
        <>
          <MiniScreens computer={computer} agents={agents} />
          {alone ? null : (
            <Seats computer={computer} agents={agents} onScreen={on.onScreen} />
          )}
          <Uses
            first={first}
            name={agents.get(first.agentId)?.name ?? ""}
            on={computer.state === "running"}
            {...on}
          />
        </>
      ) : (
        <GiveComputer
          workspaceId={on.workspaceId}
          computer={computer}
          agents={[...agents.values()].filter(
            (agent) => agent.workspaceId === on.workspaceId,
          )}
        />
      )}
    </div>
  );
}
