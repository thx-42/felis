import type { Provider } from "@felis/shared";
import { useState } from "react";
import { createPortal } from "react-dom";
import { useTranslation } from "react-i18next";
import { FormDialog } from "../app-views/form-dialog.tsx";
import { Icon } from "../kit/icon.tsx";
import { BrandLogo } from "../models/brand-logo.tsx";
import { prettyModel } from "../models/model-name.ts";
import { providerBrand } from "../models/provider-brand.ts";
import { useModels, useProviders } from "../onboarding/queries.ts";
import { errorText } from "../settings/errors.ts";
import type { RaceChoice } from "./race-run.ts";

const AGENT_KEY = "agent";

function keyOf(provider: string): string {
  return `model:${provider}`;
}

function ProviderChoice({
  provider,
  selected,
  canAdd,
  onToggle,
}: {
  provider: Provider;
  selected: boolean;
  canAdd: boolean;
  onToggle: (choice: RaceChoice) => void;
}) {
  const { t } = useTranslation("projects");
  const models = useModels(provider.id).data?.models ?? [];
  const model = models[0];
  const { brand, label } = providerBrand(provider.preset);
  const named = [provider.preset, label].includes(provider.name);
  const shown = named ? label : `${label} · ${provider.name}`;
  const detail = model === undefined ? "…" : prettyModel(model);
  return (
    <button
      type="button"
      className="m-row m-code-racepick"
      aria-pressed={selected}
      disabled={model === undefined && !selected}
      onClick={() => {
        if (model !== undefined) {
          onToggle({
            label: `${shown} · ${prettyModel(model)}`,
            responder: {
              kind: "model",
              provider: provider.name,
              model,
            },
          });
        }
      }}
    >
      <span className="m-tx">
        <b>{shown}</b>
        <p>{detail}</p>
      </span>
      {selected ? (
        <span
          className="m-pc2 m-a"
          role="img"
          aria-label={t("code.race.chosen")}
        >
          <Icon name="ok" />
        </span>
      ) : null}
      {!selected && !canAdd ? <span className="m-tag">3 / 3</span> : null}
      {brand === null ? null : (
        <span aria-hidden="true">
          <BrandLogo brand={brand} />
        </span>
      )}
    </button>
  );
}

function AgentChoice({
  agentMemberId,
  agentName,
  selected,
  onToggle,
}: {
  agentMemberId: string | undefined;
  agentName: string;
  selected: boolean;
  onToggle: () => void;
}) {
  const { t } = useTranslation("projects");
  if (agentMemberId === undefined) return null;
  return (
    <button
      type="button"
      className="m-row m-code-racepick"
      aria-pressed={selected}
      onClick={onToggle}
    >
      <span className="m-tx">
        <b>{agentName || t("code.who.agent")}</b>
        <p>{t("code.who.agent")}</p>
      </span>
      {selected ? (
        <span
          className="m-pc2 m-a"
          role="img"
          aria-label={t("code.race.chosen")}
        >
          <Icon name="ok" />
        </span>
      ) : null}
    </button>
  );
}

/**
 * Choosing two or three responders for one request: the agent and/or the
 * connected providers, each with the provider's first model.
 */
export function RaceDialog({
  workspaceId,
  agentMemberId,
  agentName,
  onSubmit,
  onClose,
}: {
  workspaceId: string;
  agentMemberId: string | undefined;
  agentName: string;
  onSubmit: (choices: readonly RaceChoice[]) => Promise<void>;
  onClose: () => void;
}) {
  const { t } = useTranslation("projects");
  const providers = (useProviders(workspaceId).data ?? []).filter(
    (entry) => providerBrand(entry.preset).label !== "ElevenLabs",
  );
  const [selected, setSelected] = useState<Map<string, RaceChoice>>(new Map());
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const toggle = (key: string, choice: RaceChoice) => {
    setError(null);
    setSelected((current) => {
      const next = new Map(current);
      if (next.has(key)) next.delete(key);
      else if (next.size < 3) next.set(key, choice);
      return next;
    });
  };
  const choices = [...selected.values()];
  const canSubmit = choices.length >= 2 && choices.length <= 3 && !pending;
  const submit = async () => {
    if (!canSubmit) return;
    setPending(true);
    setError(null);
    try {
      await onSubmit(choices);
      onClose();
    } catch (failure) {
      setError(new Error(errorText(failure)));
    } finally {
      setPending(false);
    }
  };
  const dialog = (
    <FormDialog
      title={t("code.race.pickTitle")}
      submitLabel={t("code.race.go")}
      canSubmit={canSubmit}
      state={{ isPending: pending, error }}
      onClose={onClose}
      onSubmit={() => void submit()}
    >
      <p className="m-hint2 m-code-racehint">{t("code.race.pickHint")}</p>
      <div className="m-lst m-code-racelist">
        <AgentChoice
          agentMemberId={agentMemberId}
          agentName={agentName}
          selected={selected.has(AGENT_KEY)}
          onToggle={() =>
            toggle(AGENT_KEY, {
              label: agentName || t("code.who.agent"),
              responder: { kind: "agent" },
            })
          }
        />
        {providers.map((provider) => (
          <ProviderChoice
            key={provider.id}
            provider={provider}
            selected={selected.has(keyOf(provider.name))}
            canAdd={selected.size < 3}
            onToggle={(choice) => toggle(keyOf(provider.name), choice)}
          />
        ))}
      </div>
    </FormDialog>
  );
  return typeof document === "undefined"
    ? dialog
    : createPortal(dialog, document.body);
}
