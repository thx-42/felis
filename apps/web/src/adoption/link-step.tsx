import type { Provider } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ModelPicker } from "../agents/model-picker.tsx";
import { BrandLogo } from "../models/brand-logo.tsx";
import { providerBrand } from "../models/provider-brand.ts";
import { ChatgptConnect } from "../onboarding/chatgpt-connect.tsx";
import { ConfiguredProviders } from "../onboarding/configured-providers.tsx";
import { ProviderForm } from "../onboarding/provider-form.tsx";
import {
  ProviderPicker,
  useChoiceLabel,
} from "../onboarding/provider-picker.tsx";
import { useModels, useProviders } from "../onboarding/queries.ts";
import { useAiSettings } from "../settings/ai-queries.ts";
import { FreeSetup } from "../settings/free-models.tsx";
import { ClaudeSetup } from "../settings/subscription-connection.tsx";
import { useSubscriptionStatus } from "../settings/subscription-queries.ts";
import type { Adoption } from "./state.ts";

export type Mind = { provider: string; model: string };
type Link = NonNullable<Adoption["link"]>;

/** Whether this account can answer: a pending ChatGPT login cannot yet. */
function useAnswers(provider: Provider | undefined): boolean {
  const chatgpt = provider?.preset === "chatgpt" ? provider.id : undefined;
  const status = useSubscriptionStatus(chatgpt);
  if (provider === undefined) return false;
  return chatgpt === undefined || status.data?.state === "connected";
}

/** The model it will think with: the space's own, else the first one there. */
export function useMind(workspaceId: string, provider: Provider | undefined) {
  const [picked, setPicked] = useState<Partial<Mind>>({});
  const ready = useAnswers(provider);
  const first = useModels(ready ? provider?.id : undefined).data?.models[0];
  const preferred = useAiSettings(workspaceId).data?.settings.defaultModel;
  const base =
    preferred?.provider === provider?.name && preferred
      ? { provider: preferred.provider, model: preferred.model }
      : { provider: provider?.name ?? "", model: first ?? "" };
  const mind: Mind = { ...base, ...picked };
  return {
    mind,
    ready: ready && mind.provider !== "" && mind.model !== "",
    answers: ready,
    pick: (patch: Partial<Mind>) =>
      setPicked((current) => ({ ...current, ...patch })),
  };
}

/** The account just linked, of the kind the human chose. */
export function useLinked(workspaceId: string, link: Link | undefined) {
  return useProviders(workspaceId).data?.findLast(
    (entry) => entry.preset === link,
  );
}

/** The chosen provider, under its logo. */
function Chosen({ link }: { link: Link }) {
  const label = useChoiceLabel();
  const { brand } = providerBrand(link);
  return (
    <h3 className="flex items-center gap-2">
      {brand === null ? null : <BrandLogo brand={brand} />}
      {label(link)}
    </h3>
  );
}

/** What the chosen provider needs before it answers. */
function Setup({ workspaceId, link }: { workspaceId: string; link: Link }) {
  const { t } = useTranslation("adoption");
  switch (link) {
    case "chatgpt":
      return (
        <ChatgptConnect
          workspaceId={workspaceId}
          onConnected={() => undefined}
        />
      );
    case "claude":
      return <ClaudeSetup workspaceId={workspaceId} />;
    case "opencode-free":
      return <FreeSetup workspaceId={workspaceId} />;
    default:
      return (
        <>
          <ProviderForm
            workspaceId={workspaceId}
            preset={link}
            onAdded={() => undefined}
          />
          <p className="m-hint2">{t("talk.keySafe")}</p>
        </>
      );
  }
}

/** Every provider at once, then the one chosen, without leaving the conversation. */
export function LinkStep({
  workspaceId,
  link,
  provider,
  state,
  onLink,
}: {
  workspaceId: string;
  link: Link | undefined;
  provider: Provider | undefined;
  state: ReturnType<typeof useMind>;
  onLink: (link: Link | undefined) => void;
}) {
  const { t } = useTranslation("adoption");
  if (link === undefined)
    return (
      <div className="m-link m-new">
        <ProviderPicker value={undefined} configured={[]} onChange={onLink} />
      </div>
    );
  return (
    <div className="m-crd m-link">
      <Chosen link={link} />
      {provider === undefined ? (
        <Setup key={link} workspaceId={workspaceId} link={link} />
      ) : (
        <ConfiguredProviders workspaceId={workspaceId} providers={[provider]} />
      )}
      {state.answers ? (
        <ModelPicker
          workspaceId={workspaceId}
          provider={state.mind.provider}
          model={state.mind.model}
          onChange={state.pick}
        />
      ) : null}
      <button
        type="button"
        className="m-lk2 self-start"
        onClick={() => onLink(undefined)}
      >
        {t("talk.otherAi")}
      </button>
    </div>
  );
}
