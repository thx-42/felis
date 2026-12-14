import type { AgentSummary, WorkspaceComputer } from "@felis/shared";
import { useTranslation } from "react-i18next";
import { MiniScreens } from "../computer/mini-screens.tsx";
import { useSeatControl, useSleepComputer } from "../computer/queries.ts";
import { computerName } from "../computer/seat-state.ts";
import { MoonIcon, NappingCat, SeatState } from "../computer/sleeping.tsx";
import { Button } from "../ui/button.tsx";
import { PixLoader } from "../ui/pix-loader.tsx";
import { errorText } from "./errors.ts";

function PowerState({
  computer,
  waking,
}: {
  computer: WorkspaceComputer;
  waking: boolean;
}) {
  const { t } = useTranslation("computer");
  const look = "inline-flex items-center gap-2 font-medium text-sm";
  if (waking) {
    return (
      <span className={look}>
        <PixLoader />
        {t("state.waking")}
      </span>
    );
  }
  if (computer.state === "running") {
    return (
      <span className={look}>
        <i aria-hidden="true" className="dot" />
        {t("state.on")}
      </span>
    );
  }
  if (computer.state === "error") {
    return (
      <span className={`${look} text-danger`}>
        <i aria-hidden="true" className="dot err" />
        {t("state.error")}
      </span>
    );
  }
  return (
    <span className={`${look} text-accent`}>
      <MoonIcon />
      {t("state.asleep")}
    </span>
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
    <li className="card flex flex-col overflow-hidden">
      <MiniScreens computer={computer} agents={agents} className="h-[168px]" />
      <div className="flex flex-1 flex-col gap-3.5 px-[18px] pt-4 pb-[18px]">
        <div className="flex items-center justify-between gap-3">
          <h3 className="min-w-0 truncate font-semibold text-base">
            {computerName(computer)}
          </h3>
          <PowerState computer={computer} waking={control.isPending} />
        </div>
        {computer.agents.length === 0 ? (
          <p className="t3 text-sm">{t("computers.nobody")}</p>
        ) : (
          <ul className="-mx-2.5 flex flex-col gap-0.5">
            {computer.agents.map((agent) => (
              <li key={agent.agentId}>
                <button
                  type="button"
                  className="row min-h-[42px] w-full cursor-pointer text-left"
                  onClick={() => onScreen(agent.agentId)}
                >
                  <NappingCat
                    agent={agents.get(agent.agentId)}
                    size={28}
                    asleep={agent.activity === null}
                  />
                  <span className="min-w-0 flex-1 truncate font-medium">
                    {agents.get(agent.agentId)?.name ?? ""}
                  </span>
                  <SeatState agent={agent} />
                </button>
              </li>
            ))}
          </ul>
        )}
        {error ? (
          <p role="alert" className="text-danger text-sm">
            {errorText(error)}
          </p>
        ) : null}
        <div className="mt-auto flex flex-wrap gap-2">
          {on ? (
            <>
              <Button
                variant="secondary"
                size="sm"
                disabled={first === undefined}
                onClick={() => first && onScreen(first.agentId)}
              >
                {t("actions.see")}
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={sleep.isPending}
                onClick={() => sleep.mutate(computer.id)}
              >
                {t("actions.sleep")}
              </Button>
            </>
          ) : (
            <Button
              variant="secondary"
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
          <span className="flex-1" />
          <Button variant="ghost" size="sm" onClick={onConfigure}>
            {t("actions.configure")}
          </Button>
        </div>
      </div>
    </li>
  );
}
