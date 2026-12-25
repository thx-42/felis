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
import { Button } from "../ui/button.tsx";
import { CardError, CardPan } from "./card-pan.tsx";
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
      className="block aspect-video w-full cursor-pointer overflow-hidden rounded-[12px] border border-line-2"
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
    <CardPan
      icon="screen"
      hue={40}
      label={t("handover.label")}
      title={t("handover.title", { name: agentName })}
      text={withReason ? card.reason : undefined}
    >
      {agentId === undefined ? null : (
        <Preview agentId={agentId} label={t("handover.take")} onTake={take} />
      )}
      {page === undefined ? null : (
        <p className="truncate text-[13px]!">{t("handover.page", { page })}</p>
      )}
      <CardError error={failure} />
      <div className="m-cks">
        {agentId === undefined ? null : (
          <Button variant="accent" disabled={busy} onClick={take}>
            {t("handover.take")}
          </Button>
        )}
        <Button
          variant={agentId === undefined ? "accent" : "secondary"}
          disabled={busy}
          onClick={() => void answer("done")}
        >
          {t("handover.done")}
        </Button>
        <Button
          variant="ghost"
          disabled={busy}
          onClick={() => void answer("failed")}
        >
          {t("handover.failed")}
        </Button>
      </div>
    </CardPan>
  );
}
