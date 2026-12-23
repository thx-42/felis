import type { Provider } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ModelPicker } from "../agents/model-picker.tsx";
import { ChatgptConnect } from "../onboarding/chatgpt-connect.tsx";
import { ConfiguredProviders } from "../onboarding/configured-providers.tsx";
import { ProviderForm } from "../onboarding/provider-form.tsx";
import { type Choice, ProviderPicker } from "../onboarding/provider-picker.tsx";
import { useModels, useProviders } from "../onboarding/queries.ts";
import { useAiSettings } from "../settings/ai-queries.ts";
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

/** The account just linked, or the one the human chose to link. */
export function useLinked(workspaceId: string, link: Link | undefined) {
  const list = (useProviders(workspaceId).data ?? []).filter(
    (entry) => entry.preset !== "elevenlabs",
  );
  if (link === "chatgpt" || link === "claude")
    return list.find((entry) => entry.preset === link);
  return list.findLast(
    (entry) => entry.preset !== "chatgpt" && entry.preset !== "claude",
  );
}

function KeyChooser({
  workspaceId,
  onSubscription,
}: {
  workspaceId: string;
  onSubscription: (link: Link) => void;
}) {
  const [choice, setChoice] = useState<Choice>("opencode-go");
  return (
    <>
      <ProviderPicker
        value={choice}
        configured={[]}
        onChange={(next) =>
          next === "chatgpt" || next === "claude"
            ? onSubscription(next)
            : setChoice(next)
        }
      />
      {choice === "chatgpt" || choice === "claude" ? null : (
        <ProviderForm
          key={choice}
          workspaceId={workspaceId}
          preset={choice}
          onAdded={() => undefined}
        />
      )}
    </>
  );
}

/** Links the account without leaving the conversation. */
export function LinkStep({
  workspaceId,
  link,
  provider,
  state,
  onLink,
  onBack,
}: {
  workspaceId: string;
  link: Link;
  provider: Provider | undefined;
  state: ReturnType<typeof useMind>;
  onLink: (link: Link) => void;
  onBack: () => void;
}) {
  const { t } = useTranslation("adoption");
  return (
    <div className="m-crd m-link">
      {provider !== undefined ? (
        <ConfiguredProviders workspaceId={workspaceId} providers={[provider]} />
      ) : link === "chatgpt" ? (
        <ChatgptConnect
          workspaceId={workspaceId}
          onConnected={() => undefined}
        />
      ) : link === "claude" ? (
        <ClaudeSetup workspaceId={workspaceId} />
      ) : (
        <KeyChooser workspaceId={workspaceId} onSubscription={onLink} />
      )}
      {state.answers ? (
        <ModelPicker
          workspaceId={workspaceId}
          provider={state.mind.provider}
          model={state.mind.model}
          onChange={state.pick}
        />
      ) : null}
      <button type="button" className="m-lk2 self-start" onClick={onBack}>
        {t("talk.otherAi")}
      </button>
    </div>
  );
}
