import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../ui/button.tsx";
import { CloseIcon } from "../ui/close-icon.tsx";
import {
  computerScreenUrl,
  screenUrl,
  useComputer,
  useComputerControl,
  useControlComputer,
  useWorkspaceComputers,
} from "./queries.ts";
import { Screen } from "./screen.tsx";

type Common = { onClose: () => void };

type AgentPanel = Common & { agentId: string; agentName: string };
type ComputerPanel = Common & {
  computerId: string;
  computerName: string;
  workspaceId: string;
};

/** A 24x24 stroke icon, as in the board. */
function Icon({ size, d }: { size: number; d: string }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={d} />
    </svg>
  );
}

function ScreenPanelView({
  title,
  hint,
  held,
  taking,
  url,
  onTake,
  onClose,
}: {
  title: string;
  hint: string;
  held: boolean;
  taking: boolean;
  url: string;
  onTake: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation("computer");
  const frame = useRef<HTMLDivElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (dialog.current?.open === false) dialog.current.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-label={t("panel.screenLabel")}
      // While the human holds the computer, Escape belongs to it.
      onCancel={(event) => {
        event.stopPropagation();
        if (held) event.preventDefault();
      }}
      // A card may hold this dialog: closing it must not close the card.
      onClose={(event) => {
        event.stopPropagation();
        onClose();
      }}
      className="m-auto h-[92dvh] max-h-none w-[94vw] max-w-none flex-col rounded-lg border border-line bg-bg p-0 text-ink backdrop:bg-black/60 open:flex max-md:h-dvh max-md:w-screen max-md:rounded-none"
    >
      <header className="flex h-12 flex-none items-center gap-3 border-b border-line px-5">
        <h2 className="min-w-0 truncate font-semibold">{title}</h2>
        {held ? null : (
          <span className="chip gap-1.5">
            <span className="dot" />
            {hint}
          </span>
        )}
        <span className="flex-1" />
        {held ? null : (
          <Button disabled={taking} onClick={onTake}>
            <Icon
              size={16}
              d="M8 12V6.5a1.5 1.5 0 0 1 3 0V11M11 10V5a1.5 1.5 0 0 1 3 0v5.5M14 10.5V7a1.5 1.5 0 0 1 3 0v6.5a6 6 0 0 1-6 6h-.5a5 5 0 0 1-4-2L4 14a1.6 1.6 0 0 1 2.5-2L8 13.5"
            />
            {t("panel.take")}
          </Button>
        )}
        <button
          type="button"
          className="icon-btn"
          aria-label={t("panel.fullscreen")}
          onClick={() => void frame.current?.requestFullscreen()}
        >
          <Icon size={17} d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
        </button>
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
        className="m-4 flex min-h-0 flex-1 overflow-hidden rounded-lg border border-line bg-bg"
      >
        <Screen url={url} control={held} className="h-full w-full" />
      </div>
      {held ? (
        <footer className="flex h-12 flex-none items-center gap-3 border-t border-line bg-panel px-5">
          <span className="dot busy" />
          <span className="t2 min-w-0 text-sm">{hint}</span>
          <span className="flex-1" />
          <Button variant="accent" size="sm" disabled={taking} onClick={onTake}>
            {t("panel.give")}
          </Button>
        </footer>
      ) : null}
    </dialog>
  );
}

/** The agent's screen over most of the page, with the take-over controls. */
function AgentScreenPanel({ agentId, agentName, onClose }: AgentPanel) {
  const { t } = useTranslation("computer");
  const status = useComputer(agentId).data;
  const control = useComputerControl(agentId);
  const held = status?.takenOver ?? false;
  const shown = status?.computers.find(
    (entry) => entry.id === status.computerId,
  );
  const computer =
    shown === undefined
      ? ""
      : (shown.name ?? t("computers.number", { number: shown.number }));
  return (
    <ScreenPanelView
      title={
        held
          ? t("panel.held", { name: agentName })
          : t(status?.using ? "panel.title" : "panel.idleTitle", {
              name: agentName,
              computer,
            })
      }
      hint={
        held
          ? t("panel.heldHint")
          : t(`panel.state.${status?.state ?? "absent"}`)
      }
      held={held}
      taking={control.isPending}
      url={screenUrl(agentId)}
      onTake={() => control.mutate({ action: held ? "give" : "take" })}
      onClose={onClose}
    />
  );
}

/** A workspace computer's screen, shared by its agents. */
function ComputerScreenPanel({
  computerId,
  computerName,
  workspaceId,
  onClose,
}: ComputerPanel) {
  const { t } = useTranslation("computer");
  const computer = useWorkspaceComputers(workspaceId).data?.computers.find(
    (entry) => entry.id === computerId,
  );
  const control = useControlComputer();
  const held = computer?.takenOver ?? false;
  return (
    <ScreenPanelView
      title={
        held
          ? t("panel.held", { name: computerName })
          : t("panel.computerTitle", { name: computerName })
      }
      hint={
        held
          ? t("panel.heldHint")
          : t(`panel.state.${computer?.state ?? "absent"}`)
      }
      held={held}
      taking={control.isPending}
      url={computerScreenUrl(computerId)}
      onTake={() =>
        control.mutate({ computerId, action: held ? "give" : "take" })
      }
      onClose={onClose}
    />
  );
}

export function ScreenPanel(props: AgentPanel | ComputerPanel) {
  return "agentId" in props ? (
    <AgentScreenPanel {...props} />
  ) : (
    <ComputerScreenPanel {...props} />
  );
}
