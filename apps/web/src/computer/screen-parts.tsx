import type { AgentSummary, ComputerAgent } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { useDmSender } from "../dms/use-dm-sender.ts";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";
import { LineIcon } from "../ui/line-icon.tsx";
import { useSeatControl } from "./queries.ts";
import { NappingCat } from "./sleeping.tsx";

export type Agents = ReadonlyMap<string, AgentSummary>;

export function ControlError({ error }: { error: unknown }) {
  if (!error) return null;
  return (
    <p role="alert" className="m-err">
      {errorText(error)}
    </p>
  );
}

export function CatOf({
  agents,
  agentId,
  asleep,
  size,
}: {
  agents: Agents;
  agentId: string;
  asleep: boolean;
  size: number;
}) {
  return <NappingCat agent={agents.get(agentId)} size={size} asleep={asleep} />;
}

/** The agents of the computer, one chip each; nothing when there is only one. */
export function Seats({
  seats,
  agents,
  shown,
  onShow,
}: {
  seats: readonly ComputerAgent[];
  agents: Agents;
  shown: string;
  onShow: (agentId: string) => void;
}) {
  const { t } = useTranslation("computer");
  if (seats.length < 2) return null;
  return (
    <fieldset aria-label={t("panel.tabs")} className="m-chips m-pct">
      {seats.map((seat) => (
        <button
          key={seat.agentId}
          type="button"
          aria-pressed={seat.agentId === shown}
          className={seat.agentId === shown ? "m-on" : undefined}
          onClick={() => onShow(seat.agentId)}
        >
          <CatOf
            agents={agents}
            agentId={seat.agentId}
            asleep={seat.activity === null}
            size={22}
          />
          {agents.get(seat.agentId)?.name ?? ""}
        </button>
      ))}
    </fieldset>
  );
}

/** Sleep, hand back and full screen, for the agent shown. */
export function SeatActions({
  computerId,
  seat,
  onFullscreen,
}: {
  computerId: string;
  seat: ComputerAgent;
  onFullscreen: () => void;
}) {
  const { t } = useTranslation("computer");
  const control = useSeatControl();
  if (seat.activity === null) return null;
  const act = (action: "sleep" | "give") =>
    control.mutate({ computerId, agentId: seat.agentId, action });
  return (
    <>
      <ControlError error={control.error} />
      <button
        type="button"
        className="m-ig max-md:hidden"
        aria-label={t("panel.fullscreen")}
        onClick={onFullscreen}
      >
        <LineIcon d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
      </button>
      {seat.takenOver ? (
        <Button
          variant="accent"
          disabled={control.isPending}
          onClick={() => act("give")}
        >
          {t("panel.give")}
        </Button>
      ) : (
        <Button
          variant="secondary"
          disabled={control.isPending}
          onClick={() => act("sleep")}
        >
          {t("actions.sleep")}
        </Button>
      )}
    </>
  );
}

/** Whose hands are on the screen, and at the foot the way to write to the agent. */
export function Foot({
  seat,
  agents,
  onWritten,
}: {
  seat: ComputerAgent;
  agents: Agents;
  onWritten: () => void;
}) {
  const { t } = useTranslation("computer");
  const agent = agents.get(seat.agentId);
  const dm = useDmSender(agent?.workspaceId, onWritten);
  return (
    <>
      {seat.takenOver ? (
        <p className="m-nt2">
          <b>{t("panel.held", { name: agent?.name ?? "" })}</b>{" "}
          {t("panel.heldHint")}
        </p>
      ) : seat.activity === null ? null : (
        <p className="m-nt2">{t("panel.touch")}</p>
      )}
      <ControlError error={dm.error} />
      <button
        type="button"
        className="m-search m-pcsay"
        disabled={dm.pending}
        onClick={() => void dm.sendDm(seat.agentId)}
      >
        <NappingCat agent={agent} size={26} asleep={seat.activity === null} />
        {t("panel.say")}
      </button>
    </>
  );
}
