import type { HandoverOutcome } from "@felis/shared";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useAgentControl } from "../computer/queries.ts";
import { Button } from "../ui/button.tsx";
import type { HandoverCard } from "./open-cards.ts";

/**
 * An agent hands its computer over: the human takes the screen, does what the
 * agent could not, then says whether it worked and the run carries on.
 */
export function HandoverPanel({
  card,
  agentId,
  agentName,
  onAnswer,
}: {
  card: HandoverCard;
  agentId: string | undefined;
  agentName: string;
  onAnswer: (outcome: HandoverOutcome) => Promise<void>;
}) {
  const { t } = useTranslation("chat");
  const navigate = useNavigate();
  const control = useAgentControl(agentId);
  const [busy, setBusy] = useState(false);

  async function answer(outcome: HandoverOutcome): Promise<void> {
    setBusy(true);
    try {
      if (agentId !== undefined) control.mutate({ action: "give" });
      await onAnswer(outcome);
    } finally {
      setBusy(false);
    }
  }

  function take(): void {
    if (agentId === undefined) return;
    control.mutate({ action: "take" });
    void navigate({
      to: ".",
      search: (previous) => ({ ...previous, screen: agentId }),
    });
  }

  return (
    <section
      aria-label={t("handover.label")}
      className="card mb-1 grid gap-3 border-warn/30 p-4"
    >
      <p className="flex items-center gap-2 text-sm font-semibold">
        <span className="dot warn" aria-hidden="true" />
        {t("handover.title", { name: agentName })}
      </p>
      <p className="text-sm">{card.reason}</p>
      {card.url === undefined ? null : (
        <p className="t3 truncate font-mono text-xs">
          {t("handover.url", { url: card.url })}
        </p>
      )}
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
