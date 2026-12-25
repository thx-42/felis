import type { ComputerStatus } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { i18n } from "../i18n/i18n.ts";
import { Box } from "../kit/bits.tsx";
import { Segmented } from "../kit/controls.tsx";
import { Row } from "../kit/row.tsx";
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
  return (
    <Box>
      <Row
        title={t("access.title")}
        text={t(`access.${status.access}.hint`)}
        aside={
          <Segmented
            label={t("access.title")}
            value={status.access}
            options={(["full", "ask"] as const).map((id) => ({
              id,
              label: t(`access.${id}.label`),
            }))}
            onChange={onChange}
          />
        }
      />
    </Box>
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
    <>
      {status.computerId === null ? null : (
        <AgentComputerCard agentId={agentId} />
      )}
      <section aria-label={t("title")}>
        {status.available ? null : <p className="m-none">{t("unavailable")}</p>}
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
          <p role="alert" className="m-err">
            {error}
          </p>
        )}
      </section>
    </>
  );
}
