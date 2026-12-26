import type { ComputerAgent } from "@felis/shared";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAgents } from "../agents/queries.ts";
import { currentLocale } from "../i18n/i18n.ts";
import { Icon } from "../kit/icon.tsx";
import { Studio } from "../kit/studio.tsx";
import { cn } from "../lib/cn.ts";
import { Button } from "../ui/button.tsx";
import { PixLoader } from "../ui/pix-loader.tsx";
import {
  screenUrl,
  useComputer,
  useSeatControl,
  useWorkspaceComputers,
} from "./queries.ts";
import { Screen } from "./screen.tsx";
import {
  type Agents,
  CatOf,
  ControlError,
  Foot,
  SeatActions,
  Seats,
} from "./screen-parts.tsx";
import { agoText } from "./seat-state.ts";

/** What stands in for the screen while there is none to see. */
function Night({
  cat,
  title,
  children,
}: {
  cat: ReactNode;
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="m-pcn">
      {cat}
      <h2>{title}</h2>
      {children}
    </div>
  );
}

function Stage({
  computerId,
  seat,
  seats,
  agents,
}: {
  computerId: string;
  seat: ComputerAgent;
  seats: readonly ComputerAgent[];
  agents: Agents;
}) {
  const { t } = useTranslation("computer");
  const wake = useSeatControl();
  const take = useSeatControl();
  const { agentId } = seat;
  const name = agents.get(agentId)?.name ?? "";
  const cat = (closed: boolean) =>
    CatOf({ agents, agentId, asleep: closed, size: 112 });
  if (wake.isPending) {
    return (
      <Night cat={cat(false)} title={t("panel.waking", { name })}>
        <PixLoader />
      </Night>
    );
  }
  if (seat.activity !== null) {
    return (
      <>
        <Screen
          url={screenUrl({ computerId, agentId })}
          control={seat.takenOver}
          className="h-full w-full"
        />
        {seat.takenOver ? null : (
          <button
            type="button"
            className="m-pctake"
            aria-label={t("panel.take")}
            disabled={take.isPending}
            onClick={() => take.mutate({ computerId, agentId, action: "take" })}
          />
        )}
        <div className="absolute inset-x-3 top-3 z-10">
          <ControlError error={take.error} />
        </div>
      </>
    );
  }
  if (seat.state === "waiting") {
    const names = seats
      .filter((one) => one.state === "working")
      .map((one) => agents.get(one.agentId)?.name ?? "");
    return (
      <Night cat={cat(false)} title={t("panel.waiting", { name })}>
        {names.length === 0 ? null : (
          <p className="m-nt2">
            {t("panel.waitingHint", {
              count: names.length,
              names: new Intl.ListFormat(currentLocale()).format(names),
            })}
          </p>
        )}
      </Night>
    );
  }
  return (
    <Night cat={cat(true)} title={t("panel.asleep", { name })}>
      <p className="m-nt2">
        {seat.asleepSince === null
          ? t("panel.neverCame")
          : `${t("panel.since", { time: agoText(seat.asleepSince) })} ${t("panel.kept")}`}
      </p>
      <Button
        variant="accent"
        onClick={() => wake.mutate({ computerId, agentId, action: "wake" })}
      >
        {t("actions.wake")}
      </Button>
      <ControlError error={wake.error} />
    </Night>
  );
}

/** The computer shown and who is in it; the agent's own when none is named. */
type Where = {
  /** A computer of this workspace; the agent's current one without it. */
  computerId?: string;
  workspaceId?: string;
};

function useShown(agentId: string, { computerId, workspaceId }: Where) {
  const status = useComputer(agentId).data;
  const list = useAgents().data?.agents ?? [];
  const agents: Agents = new Map(list.map((agent) => [agent.id, agent]));
  const wanted = computerId ?? status?.computerId ?? undefined;
  const { data, isPending } = useWorkspaceComputers(
    computerId ? workspaceId : status?.workspaceId,
  );
  const computer = data?.computers.find((one) => one.id === wanted);
  return { agents, computer, isPending };
}

function Back({ onBack }: { onBack: () => void }) {
  const { t } = useTranslation("computer");
  return (
    <button
      type="button"
      className="m-round"
      aria-label={t("panel.close")}
      onClick={onBack}
    >
      <Icon name="back" />
    </button>
  );
}

/** A native dialog, open as long as it is mounted. */
function useModal() {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (dialog.current?.open !== false) return;
    dialog.current.showModal();
    // Nothing is chosen yet: no ring on the way back.
    dialog.current.focus();
  }, []);
  return dialog;
}

/** An agent's screen over the whole window, with a chip for each of the others. */
export function ScreenPanel({
  agentId,
  onClose,
  ...where
}: Where & {
  agentId: string;
  onClose: () => void;
}) {
  const { t } = useTranslation("computer");
  const frame = useRef<HTMLDivElement>(null);
  const dialog = useModal();
  const [tab, setTab] = useState(agentId);
  const { agents, computer, isPending } = useShown(agentId, where);
  const seat = computer?.agents.find((one) => one.agentId === tab);
  const agent = agents.get(tab);
  return (
    <dialog
      ref={dialog}
      tabIndex={-1}
      aria-label={t("panel.screenLabel")}
      // While the human holds the screen, Escape belongs to it.
      onCancel={(event) => {
        event.stopPropagation();
        if (seat?.takenOver === true) event.preventDefault();
      }}
      // A card may hold this dialog: closing it must not close the card.
      onClose={(event) => {
        event.stopPropagation();
        onClose();
      }}
      className="m-whole"
    >
      <Studio
        plain={false}
        hue={agent?.appearance.hue ?? 270}
        back={<Back onBack={onClose} />}
        title={
          agent
            ? t("panel.screenOf", { name: agent.name })
            : t("panel.screenLabel")
        }
        actions={
          computer && seat ? (
            <SeatActions
              computerId={computer.id}
              seat={seat}
              onFullscreen={() => void frame.current?.requestFullscreen()}
            />
          ) : null
        }
        foot={
          seat ? <Foot seat={seat} agents={agents} onWritten={onClose} /> : null
        }
      >
        <Seats
          seats={computer?.agents ?? []}
          agents={agents}
          shown={tab}
          onShow={setTab}
        />
        <div
          ref={frame}
          className={cn("m-pcf", seat?.takenOver === true && "m-on")}
        >
          {computer && seat ? (
            <Stage
              key={tab}
              computerId={computer.id}
              seat={seat}
              seats={computer.agents}
              agents={agents}
            />
          ) : isPending ? null : (
            <p className="m-none m-auto">{t("panel.none")}</p>
          )}
        </div>
      </Studio>
    </dialog>
  );
}
