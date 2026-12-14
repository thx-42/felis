import type { ComputerStatus } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { i18n } from "../i18n/i18n.ts";
import { ApiError } from "../lib/api.ts";
import { AgentComputerCard } from "./agent-computer-card.tsx";
import { ComputerRights } from "./agent-computers.tsx";
import { useComputer, useComputerSettings } from "./queries.ts";

function failureText(failure: unknown): string {
  return failure instanceof ApiError
    ? failure.message
    : i18n.t("computer:actionFailed");
}

function AccessChoice({
  status,
  onChange,
}: {
  status: ComputerStatus;
  onChange: (access: ComputerStatus["access"]) => void;
}) {
  const { t } = useTranslation("computer");
  const options = ["full", "ask"] as const;
  return (
    <div className="grid gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <b className="text-sm">{t("access.title")}</b>
          <p className="t3 text-xs">{t("access.hint")}</p>
        </div>
        <fieldset className="seg" aria-label={t("access.title")}>
          {options.map((value) => (
            <button
              key={value}
              type="button"
              className={status.access === value ? "on" : undefined}
              aria-pressed={status.access === value}
              onClick={() => onChange(value)}
            >
              {t(`access.${value}.label`)}
            </button>
          ))}
        </fieldset>
      </div>
      <p className="t3 text-xs">{t(`access.${status.access}.hint`)}</p>
    </div>
  );
}

function Heading({ available }: { available: boolean }) {
  const { t } = useTranslation("computer");
  return (
    <div className="grid gap-1">
      <h2 className="h2">{t("title")}</h2>
      <p className="t3 text-xs">
        {t(available ? "agent.hint" : "unavailable")}
      </p>
    </div>
  );
}

/** The computer section of an agent's page: the right and its use. */
export function ComputerSettings({
  agentId,
  agentName,
}: {
  agentId: string;
  agentName: string;
}) {
  const status = useComputer(agentId).data;
  const { t } = useTranslation("computer");
  const settings = useComputerSettings(agentId);
  const [error, setError] = useState<string>();
  if (status === undefined) return null;

  function act(run: () => Promise<unknown>) {
    setError(undefined);
    run().catch((failure: unknown) => setError(failureText(failure)));
  }
  const busy = settings.isPending;
  const set = (enabled: boolean, access = status.access) =>
    act(() => settings.mutateAsync({ enabled, access }));

  return (
    <div className="flex flex-col gap-6">
      {status.computerId === null ? null : (
        <AgentComputerCard agentId={agentId} />
      )}
      <section aria-label={t("title")} className="card card-pad grid gap-4">
        <Heading available={status.available} />
        {status.available ? (
          <ComputerRights
            agentId={agentId}
            agentName={agentName}
            status={status}
            busy={busy}
            onFirst={() => set(true)}
          />
        ) : null}
        {status.available && status.enabled ? (
          <AccessChoice
            status={status}
            onChange={(access) => set(true, access)}
          />
        ) : null}
        {error === undefined ? null : (
          <p role="alert" className="text-xs text-danger">
            {error}
          </p>
        )}
      </section>
    </div>
  );
}
