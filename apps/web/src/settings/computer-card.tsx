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

function PowerState({ computer }: { computer: WorkspaceComputer }) {
  const { t } = useTranslation("computer");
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

/** The keys of a computer: what one does with it first, then the quiet ones. */
function Keys({
  computer,
  first,
  main,
  onWrite,
  onScreen,
  onConfigure,
}: {
  computer: WorkspaceComputer;
  /** Whose screen is shown, and who is written to. */
  first: ComputerAgent | undefined;
} & Pick<CardProps, "main" | "onWrite" | "onScreen" | "onConfigure">) {
  const { t } = useTranslation("computer");
  const control = useSeatControl();
  const sleep = useSleepComputer();
  const error = control.error ?? sleep.error;
  const on = computer.state === "running";
  return (
    <>
      {error ? (
        <p role="alert" className="m-err">
          {errorText(error)}
        </p>
      ) : null}
      <div className={on ? "m-two" : "m-cks"}>
        {on ? (
          <>
            <Button
              variant="secondary"
              disabled={first === undefined}
              onClick={() => first && onWrite(first.agentId)}
            >
              {t("actions.write")}
            </Button>
            <Button
              variant={main ? "accent" : "secondary"}
              disabled={first === undefined}
              onClick={() => first && onScreen(first.agentId)}
            >
              {t("actions.see")}
            </Button>
          </>
        ) : (
          <Button
            variant="secondary"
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
            {control.isPending ? <Pix /> : null}
            {t("actions.wake")}
          </Button>
        )}
      </div>
      <div className="m-pcq">
        <Button variant="ghost" size="sm" onClick={onConfigure}>
          {t("actions.configure")}
        </Button>
        {on ? (
          <Button
            variant="ghost"
            size="sm"
            disabled={sleep.isPending}
            onClick={() => sleep.mutate(computer.id)}
          >
            {t("actions.sleep")}
          </Button>
        ) : null}
      </div>
    </>
  );
}

type CardProps = {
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
  const { t } = useTranslation("computer");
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
        text={
          alone ? (
            <span>{seatText(alone).text}</span>
          ) : (
            `${t("dialog.memory")} · ${memoryText(computer.memoryMb)}`
          )
        }
        aside={<PowerState computer={computer} />}
      />
      <MiniScreens computer={computer} agents={agents} />
      {alone ? null : (
        <Seats computer={computer} agents={agents} onScreen={on.onScreen} />
      )}
      <Keys computer={computer} first={first} {...on} />
    </div>
  );
}
