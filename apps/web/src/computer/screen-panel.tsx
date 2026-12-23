import type { AgentSummary, ComputerAgent } from "@felis/shared";
import { type ReactNode, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAgents } from "../agents/queries.ts";
import { currentLocale } from "../i18n/i18n.ts";
import { cn } from "../lib/cn.ts";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";
import { CloseIcon } from "../ui/close-icon.tsx";
import { LineIcon } from "../ui/line-icon.tsx";
import { PixLoader } from "../ui/pix-loader.tsx";
import {
  screenUrl,
  useComputer,
  useSeatControl,
  useWorkspaceComputers,
} from "./queries.ts";
import { Screen } from "./screen.tsx";
import { agoText, computerName } from "./seat-state.ts";
import { MoonIcon, NappingCat } from "./sleeping.tsx";

type Agents = ReadonlyMap<string, AgentSummary>;

function ControlError({ error }: { error: unknown }) {
  if (!error) return null;
  return (
    <p role="alert" className="text-danger">
      {errorText(error)}
    </p>
  );
}

/** The agents of the computer, one tab each. */
function Tabs({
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
  return (
    <fieldset
      aria-label={t("panel.tabs")}
      className="flex min-w-0 gap-1.5 overflow-x-auto max-md:order-2 max-md:basis-full"
    >
      {seats.map((seat) => {
        const asleep = seat.activity === null;
        const on = seat.agentId === shown;
        return (
          <button
            key={seat.agentId}
            type="button"
            aria-pressed={on}
            onClick={() => onShow(seat.agentId)}
            className={cn(
              "flex h-10 flex-none cursor-pointer items-center gap-2 rounded-md border border-transparent pr-3 pl-1.5 hover:bg-hover",
              on ? "border-line-2 bg-hover text-ink" : "text-ink-2",
            )}
          >
            <CatOf agents={agents} agentId={seat.agentId} asleep={asleep} />
            {agents.get(seat.agentId)?.name ?? ""}
            {asleep ? (
              <MoonIcon className="text-accent" />
            ) : (
              <i
                aria-hidden="true"
                className={cn("dot", seat.state === "waiting" && "warn")}
              />
            )}
          </button>
        );
      })}
    </fieldset>
  );
}

function CatOf({
  agents,
  agentId,
  asleep,
  size = 26,
}: {
  agents: Agents;
  agentId: string;
  asleep: boolean;
  size?: number;
}) {
  return <NappingCat agent={agents.get(agentId)} size={size} asleep={asleep} />;
}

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
    <div className="relative grid flex-1 place-content-center justify-items-center gap-2 overflow-hidden bg-bg p-6 text-center">
      <span aria-hidden="true" className="fade fade-down long o-15" />
      {cat}
      <h3 className="mt-4 font-semibold text-[26px] tracking-tight">{title}</h3>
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
      <Screen
        url={screenUrl({ computerId, agentId })}
        control={seat.takenOver}
        className="h-full w-full"
      />
    );
  }
  if (seat.state === "waiting") {
    const names = seats
      .filter((one) => one.state === "working")
      .map((one) => agents.get(one.agentId)?.name ?? "");
    return (
      <Night cat={cat(false)} title={t("panel.waiting", { name })}>
        {names.length === 0 ? null : (
          <p className="t2">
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
      <p className="t2">
        {seat.asleepSince === null
          ? t("panel.neverCame")
          : `${t("panel.since", { time: agoText(seat.asleepSince) })} ${t("panel.kept")}`}
      </p>
      <Button
        size="lg"
        className="mt-3.5"
        onClick={() => wake.mutate({ computerId, agentId, action: "wake" })}
      >
        {t("actions.wake")}
      </Button>
      <ControlError error={wake.error} />
    </Night>
  );
}

/** Sleep, take over and full screen, for the agent shown. */
function SeatActions({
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
  const act = (action: "sleep" | "take") =>
    control.mutate({ computerId, agentId: seat.agentId, action });
  return (
    <>
      {seat.takenOver ? null : (
        <>
          <Button
            variant="secondary"
            disabled={control.isPending}
            onClick={() => act("sleep")}
          >
            {t("actions.sleep")}
          </Button>
          <Button disabled={control.isPending} onClick={() => act("take")}>
            <LineIcon
              className="size-4"
              d="M8 12V6.5a1.5 1.5 0 0 1 3 0V11M11 10V5a1.5 1.5 0 0 1 3 0v5.5M14 10.5V7a1.5 1.5 0 0 1 3 0v6.5a6 6 0 0 1-6 6h-.5a5 5 0 0 1-4-2L4 14a1.6 1.6 0 0 1 2.5-2L8 13.5"
            />
            {t("panel.take")}
          </Button>
        </>
      )}
      <button
        type="button"
        className="icon-btn"
        aria-label={t("panel.fullscreen")}
        onClick={onFullscreen}
      >
        <LineIcon
          className="size-[17px]"
          d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"
        />
      </button>
      <ControlError error={control.error} />
    </>
  );
}

function HeldFooter({
  computerId,
  agentId,
  name,
}: {
  computerId: string;
  agentId: string;
  name: string;
}) {
  const { t } = useTranslation("computer");
  const control = useSeatControl();
  return (
    <footer className="flex min-h-12 flex-none flex-wrap items-center gap-3 border-line border-t bg-panel px-5 py-2">
      <span className="dot busy" />
      <span className="t2 min-w-0 flex-1 text-sm">
        <b className="text-ink">{t("panel.held", { name })}</b>{" "}
        {t("panel.heldHint")}
      </span>
      <Button
        variant="accent"
        size="sm"
        disabled={control.isPending}
        onClick={() => control.mutate({ computerId, agentId, action: "give" })}
      >
        {t("panel.give")}
      </Button>
      <ControlError error={control.error} />
    </footer>
  );
}

/** The computer shown and who is in it; the agent's own when none is named. */
function useShown(agentId: string, computerId: string | undefined) {
  const status = useComputer(agentId).data;
  const list = useAgents().data?.agents ?? [];
  const agents: Agents = new Map(list.map((agent) => [agent.id, agent]));
  const wanted = computerId ?? status?.computerId ?? undefined;
  const { data, isPending } = useWorkspaceComputers(
    agents.get(agentId)?.workspaceId,
  );
  const computer = data?.computers.find((one) => one.id === wanted);
  return { agents, computer, isPending };
}

/** An agent's screen over most of the page, with a tab for each of the others. */
export function ScreenPanel({
  agentId,
  computerId,
  onClose,
}: {
  agentId: string;
  computerId?: string;
  onClose: () => void;
}) {
  const { t } = useTranslation("computer");
  const frame = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [tab, setTab] = useState(agentId);
  const { agents, computer, isPending } = useShown(agentId, computerId);
  const seat = computer?.agents.find((one) => one.agentId === tab);
  useEffect(() => {
    if (dialog.current?.open === false) dialog.current.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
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
      className="m-auto h-[92dvh] max-h-none w-[94vw] max-w-none flex-col rounded-lg border border-line bg-bg p-0 text-ink backdrop:bg-black/60 open:flex max-md:h-dvh max-md:w-screen max-md:rounded-none"
    >
      <header className="flex min-h-14 flex-none flex-wrap items-center gap-2.5 border-line border-b px-4 py-2">
        <h2 className="min-w-0 truncate font-semibold max-md:flex-1">
          {computer ? computerName(computer) : ""}
        </h2>
        <Tabs
          seats={computer?.agents ?? []}
          agents={agents}
          shown={tab}
          onShow={setTab}
        />
        <span className="flex-1 max-md:hidden" />
        {computer && seat ? (
          <div className="flex flex-wrap items-center gap-2.5 max-md:order-3">
            <SeatActions
              computerId={computer.id}
              seat={seat}
              onFullscreen={() => void frame.current?.requestFullscreen()}
            />
          </div>
        ) : null}
        <button
          type="button"
          className="icon-btn"
          aria-label={t("panel.close")}
          onClick={onClose}
        >
          <CloseIcon />
        </button>
      </header>
      <div
        ref={frame}
        className="m-4 flex min-h-0 flex-1 overflow-hidden rounded-lg border border-line bg-bg max-md:m-0 max-md:rounded-none max-md:border-0"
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
          <p className="t3 m-auto">{t("panel.none")}</p>
        )}
      </div>
      {computer && seat?.takenOver === true ? (
        <HeldFooter
          computerId={computer.id}
          agentId={tab}
          name={agents.get(tab)?.name ?? ""}
        />
      ) : null}
    </dialog>
  );
}
