import type { HandoverOutcome } from "@felis/shared";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import {
  screenUrl,
  useAgentControl,
  useComputer,
} from "../computer/queries.ts";
import { Screen } from "../computer/screen.tsx";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";
import type { HandoverCard } from "./open-cards.ts";

/** The page left open, by its title; its site when the agent gave none. */
function pageName(card: HandoverCard): string | undefined {
  if (card.title !== undefined) return card.title;
  if (card.url === undefined) return undefined;
  // No host (about:blank, a file): nothing worth naming.
  return new URL(card.url).hostname || undefined;
}

/** The agent's screen as it is now, to see before taking it. */
function Preview({
  agentId,
  label,
  onTake,
}: {
  agentId: string;
  label: string;
  onTake: () => void;
}) {
  const status = useComputer(agentId).data;
  const { screen } = useSearch({ strict: false });
  const computerId = status?.computerId ?? null;
  // Asleep, or already open over the page: no second link to the screen.
  if (computerId === null || status?.seat?.activity == null) return null;
  if (screen === agentId) return null;
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onTake}
      className="block aspect-video w-full cursor-pointer overflow-hidden rounded-md border border-line"
    >
      <Screen
        url={screenUrl({ computerId, agentId })}
        control={false}
        className="pointer-events-none h-full w-full"
      />
    </button>
  );
}

/**
 * An agent hands its computer over, in the thread: the human sees its screen,
 * takes it, does what the agent could not, then says whether it worked.
 */
export function HandoverPanel({
  card,
  agentId,
  agentName,
  onAnswer,
  withReason = false,
}: {
  /** Away from the thread, where the message does not say why. */
  withReason?: boolean;
  card: HandoverCard;
  agentId: string | undefined;
  agentName: string;
  onAnswer: (outcome: HandoverOutcome) => Promise<void>;
}) {
  const { t } = useTranslation("chat");
  const navigate = useNavigate();
  const control = useAgentControl(agentId);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(undefined);
  const page = pageName(card);
  const failure = error ?? control.error;

  async function answer(outcome: HandoverOutcome): Promise<void> {
    setBusy(true);
    setError(undefined);
    control.reset();
    try {
      if (agentId !== undefined) control.mutate({ action: "give" });
      await onAnswer(outcome);
    } catch (failure) {
      setError(failure);
    } finally {
      setBusy(false);
    }
  }

  function take(): void {
    if (agentId === undefined) return;
    setError(undefined);
    control.reset();
    control.mutate({ action: "take" });
    void navigate({
      to: ".",
      search: (previous) => ({ ...previous, screen: agentId }),
    });
  }

  return (
    <section
      aria-label={t("handover.label")}
      className="card mt-2 grid gap-3 border-warn/30 p-4"
    >
      <p className="flex items-center gap-2 text-sm font-semibold">
        <span className="dot warn" aria-hidden="true" />
        {t("handover.title", { name: agentName })}
      </p>
      {withReason ? <p className="text-sm">{card.reason}</p> : null}
      {agentId === undefined ? null : (
        <Preview agentId={agentId} label={t("handover.take")} onTake={take} />
      )}
      {page === undefined ? null : (
        <p className="t3 truncate text-xs">{t("handover.page", { page })}</p>
      )}
      {failure ? (
        <p role="alert" className="text-sm text-danger">
          {errorText(failure)}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {agentId === undefined ? null : (
          <Button variant="accent" disabled={busy} onClick={take}>
            {t("handover.take")}
          </Button>
        )}
        <Button
          variant={agentId === undefined ? "accent" : "ghost"}
          disabled={busy}
          onClick={() => void answer("done")}
        >
          {t("handover.done")}
        </Button>
        <Button
          variant="ghost"
          className="text-danger"
          disabled={busy}
          onClick={() => void answer("failed")}
        >
          {t("handover.failed")}
        </Button>
      </div>
    </section>
  );
}
