import {
  type AgentSummary,
  type ComputerConfig,
  computerMemories,
  computerNaps,
  computerPlaces,
  type WorkspaceComputer,
} from "@felis/shared";
import * as Dialog from "@radix-ui/react-dialog";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  useAddComputer,
  useConfigureComputer,
  useRemoveComputer,
} from "../computer/queries.ts";
import { computerName, memoryText, spentText } from "../computer/seat-state.ts";
import { NappingCat } from "../computer/sleeping.tsx";
import { cn } from "../lib/cn.ts";
import { Button } from "../ui/button.tsx";
import { CloseIcon } from "../ui/close-icon.tsx";
import { errorText } from "./errors.ts";

function Frame({
  narrow = false,
  onClose,
  children,
}: {
  narrow?: boolean;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/40" />
        <Dialog.Content
          aria-describedby={undefined}
          className={cn(
            "m-dbox fixed top-1/2 left-1/2 z-40 flex max-h-[92dvh] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden",
            narrow ? "w-[min(27.5rem,95vw)]" : "w-[min(53.75rem,95vw)]",
          )}
        >
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** One value among a few, side by side. */
function Choice<T extends number | null>({
  legend,
  values,
  value,
  text,
  onChange,
}: {
  legend: string;
  values: readonly T[];
  value: T;
  text: (value: T) => string;
  onChange: (value: T) => void;
}) {
  return (
    <fieldset className="min-w-0">
      <legend className="label mb-1.5">{legend}</legend>
      <div className="seg flex">
        {values.map((one) => (
          <button
            key={String(one)}
            type="button"
            className={cn("flex-1 justify-center", one === value && "on")}
            aria-pressed={one === value}
            onClick={() => onChange(one)}
          >
            {text(one)}
          </button>
        ))}
      </div>
    </fieldset>
  );
}

function AgentSwitches({
  agents,
  picked,
  onChange,
}: {
  agents: readonly AgentSummary[];
  picked: readonly string[];
  onChange: (picked: string[]) => void;
}) {
  const { t } = useTranslation("computer");
  return (
    <fieldset className="min-w-0">
      <legend className="label mb-1.5">{t("dialog.agents")}</legend>
      <div className="-mx-2.5 flex flex-col gap-0.5">
        {agents.map((agent) => {
          const on = picked.includes(agent.id);
          return (
            <button
              key={agent.id}
              type="button"
              role="switch"
              aria-checked={on}
              className="row min-h-[46px] w-full cursor-pointer text-left"
              onClick={() =>
                onChange(
                  on
                    ? picked.filter((id) => id !== agent.id)
                    : [...picked, agent.id],
                )
              }
            >
              <NappingCat agent={agent} size={28} asleep={false} />
              <span className="min-w-0 flex-1 truncate font-medium">
                {agent.name}
              </span>
              <span aria-hidden="true" className={cn("switch", on && "on")} />
            </button>
          );
        })}
        {agents.length === 0 ? (
          <p className="t3 px-2.5 text-sm">{t("dialog.noAgents")}</p>
        ) : null}
      </div>
    </fieldset>
  );
}

function LocalNetworkSwitch({
  on,
  restarts,
  onChange,
}: {
  on: boolean;
  restarts: boolean;
  onChange: (on: boolean) => void;
}) {
  const { t } = useTranslation("computer");
  return (
    <div className="grid gap-1">
      <button
        type="button"
        role="switch"
        aria-checked={on}
        className="flex min-h-9 w-full cursor-pointer items-center gap-3 text-left"
        onClick={() => onChange(!on)}
      >
        <span className="label flex-1">{t("dialog.localNetwork")}</span>
        <span aria-hidden="true" className={cn("switch", on && "on")} />
      </button>
      <p className="t3 text-sm">
        {t("dialog.localNetworkHint")}
        {restarts ? ` ${t("dialog.localNetworkSleeps")}` : null}
      </p>
    </div>
  );
}

function Fields({
  draft,
  running,
  placeholder,
  agents,
  onChange,
}: {
  draft: ComputerConfig;
  running: boolean;
  placeholder: string;
  agents: readonly AgentSummary[];
  onChange: (patch: Partial<ComputerConfig>) => void;
}) {
  const { t } = useTranslation("computer");
  return (
    <div className="grid gap-6 overflow-y-auto px-5 pt-1.5 pb-5 md:grid-cols-2">
      <div className="flex min-w-0 flex-col gap-5">
        <label className="field">
          <span className="label">{t("dialog.name")}</span>
          <input
            className="input"
            maxLength={60}
            placeholder={placeholder}
            value={draft.name ?? ""}
            onChange={(event) => onChange({ name: event.target.value })}
          />
        </label>
        <div className="grid gap-1.5">
          <Choice
            legend={t("dialog.memory")}
            values={computerMemories}
            value={draft.memoryMb}
            text={memoryText}
            onChange={(memoryMb) => onChange({ memoryMb })}
          />
          <p className="m-none">
            {t("dialog.places", { count: computerPlaces(draft.memoryMb) })}
          </p>
        </div>
        <Choice
          legend={t("dialog.nap")}
          values={computerNaps}
          value={draft.sleepAfterMinutes}
          text={(value) =>
            value === null ? t("dialog.never") : spentText(value * 60_000)
          }
          onChange={(sleepAfterMinutes) => onChange({ sleepAfterMinutes })}
        />
        <LocalNetworkSwitch
          on={draft.localNetwork}
          restarts={running}
          onChange={(localNetwork) => onChange({ localNetwork })}
        />
      </div>
      <AgentSwitches
        agents={agents}
        picked={draft.agentIds}
        onChange={(agentIds) => onChange({ agentIds })}
      />
    </div>
  );
}

function RemoveDialog({
  computer,
  onKeep,
  onRemoved,
}: {
  computer: WorkspaceComputer;
  onKeep: () => void;
  onRemoved: () => void;
}) {
  const { t } = useTranslation("computer");
  const remove = useRemoveComputer();
  return (
    <Frame narrow onClose={onKeep}>
      <div className="flex flex-col gap-2 px-6 pt-6 pb-5">
        <Dialog.Title className="h1">
          {t("dialog.removeTitle", { name: computerName(computer) })}
        </Dialog.Title>
        <p className="t2">{t("dialog.removeHint")}</p>
        {remove.error ? (
          <p role="alert" className="m-err">
            {errorText(remove.error)}
          </p>
        ) : null}
      </div>
      <footer className="flex justify-end gap-2.5 border-line border-t px-5 py-4">
        <Button variant="secondary" onClick={onKeep}>
          {t("dialog.keep")}
        </Button>
        <Button
          variant="danger"
          disabled={remove.isPending}
          onClick={() => remove.mutate(computer.id, { onSuccess: onRemoved })}
        >
          {t("dialog.remove")}
        </Button>
      </footer>
    </Frame>
  );
}

function known<T extends number | null>(
  values: readonly T[],
  value: number | null,
  otherwise: T,
): T {
  return values.find((one) => one === value) ?? otherwise;
}

/** The choices already made for a computer. */
export function draftOf(computer: WorkspaceComputer): ComputerConfig {
  return {
    name: computer.name ?? "",
    memoryMb: known(computerMemories, computer.memoryMb, 2048),
    sleepAfterMinutes:
      computer.sleepAfterMinutes === null
        ? null
        : known(computerNaps, computer.sleepAfterMinutes, 15),
    localNetwork: computer.localNetwork,
    agentIds: computer.agents.map((agent) => agent.agentId),
  };
}

/** A new computer; the only agent of a space gets it, there is no one else. */
function newDraft(agents: readonly AgentSummary[]): ComputerConfig {
  const [only, ...others] = agents;
  return {
    name: "",
    memoryMb: 2048,
    sleepAfterMinutes: 15,
    localNetwork: false,
    agentIds: only && others.length === 0 ? [only.id] : [],
  };
}

/** Adds a computer, or changes one: the same few choices. */
export function ComputerDialog({
  workspaceId,
  computer,
  number,
  agents,
  onClose,
}: {
  workspaceId: string;
  /** The one to change; a new one without it. */
  computer: WorkspaceComputer | undefined;
  /** What an unnamed computer is called. */
  number: number;
  agents: readonly AgentSummary[];
  onClose: () => void;
}) {
  const { t } = useTranslation(["computer", "common"]);
  const [draft, setDraft] = useState(() =>
    computer ? draftOf(computer) : newDraft(agents),
  );
  const [removing, setRemoving] = useState(false);
  const add = useAddComputer(workspaceId);
  const configure = useConfigureComputer(computer?.id ?? "");
  const save = computer ? configure : add;
  if (removing && computer) {
    return (
      <RemoveDialog
        computer={computer}
        onKeep={() => setRemoving(false)}
        onRemoved={onClose}
      />
    );
  }
  return (
    <Frame onClose={onClose}>
      <form
        className="flex min-h-0 flex-col"
        onSubmit={(event) => {
          event.preventDefault();
          const name = draft.name?.trim() || null;
          save.mutate({ ...draft, name }, { onSuccess: onClose });
        }}
      >
        <header className="flex items-center justify-between gap-3 px-5 py-4">
          <Dialog.Title className="h2 min-w-0 truncate">
            {computer ? computerName(computer) : t("dialog.new")}
          </Dialog.Title>
          <Dialog.Close className="icon-btn" aria-label={t("dialog.close")}>
            <CloseIcon />
          </Dialog.Close>
        </header>
        <Fields
          draft={draft}
          running={computer?.state === "running"}
          placeholder={computerName({ name: null, number })}
          agents={agents}
          onChange={(patch) => setDraft({ ...draft, ...patch })}
        />
        {save.error ? (
          <p role="alert" className="m-err">
            {errorText(save.error)}
          </p>
        ) : null}
        <footer className="flex flex-wrap items-center gap-2.5 border-line border-t px-5 py-4">
          {computer ? (
            <Button
              variant="ghost"
              className="text-danger"
              onClick={() => setRemoving(true)}
            >
              {t("dialog.remove")}
            </Button>
          ) : null}
          <span className="flex-1" />
          <Button
            variant="secondary"
            className="max-md:hidden"
            onClick={onClose}
          >
            {t("dialog.cancel")}
          </Button>
          <Button type="submit" disabled={save.isPending}>
            {t(computer ? "dialog.save" : "dialog.create")}
          </Button>
        </footer>
      </form>
    </Frame>
  );
}
