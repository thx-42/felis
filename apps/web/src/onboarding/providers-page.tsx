import {
  type ApiKeyPreset,
  type CreateProvider,
  type Provider,
  type ProviderPreset,
  providerSchema,
} from "@felis/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useNavigate, useParams } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { ApiError, api } from "../lib/api.ts";
import { LentAccounts } from "../settings/lent-accounts.tsx";
import { ClaudeSetup } from "../settings/subscription-connection.tsx";
import { useSubscriptionStatus } from "../settings/subscription-queries.ts";
import { useSpace } from "../space/queries.ts";
import { Button } from "../ui/button.tsx";
import { Input } from "../ui/input.tsx";
import { ChatgptConnect } from "./chatgpt-connect.tsx";
import { ConfiguredProviders } from "./configured-providers.tsx";
import { buildProviderBody } from "./form.ts";
import { OnboardingLayout } from "./onboarding-layout.tsx";
import { type Choice, ProviderPicker } from "./provider-picker.tsx";
import { useProviders } from "./queries.ts";

const fieldClass = "field label";

function ProviderFields({
  preset,
  baseUrl,
  apiKey,
  onBaseUrl,
  onApiKey,
}: {
  preset: ProviderPreset;
  baseUrl: string;
  apiKey: string;
  onBaseUrl: (value: string) => void;
  onApiKey: (value: string) => void;
}) {
  const { t } = useTranslation("onboarding");
  return (
    <>
      {preset === "openai-compatible" ? (
        <label htmlFor="provider-base-url" className={fieldClass}>
          {t("providers.baseUrlLabel")}
          <Input
            id="provider-base-url"
            type="url"
            value={baseUrl}
            onChange={(event) => onBaseUrl(event.target.value)}
            placeholder={t("providers.baseUrlPlaceholder")}
            autoComplete="off"
          />
        </label>
      ) : null}
      <label htmlFor="provider-key" className={fieldClass}>
        {t("providers.apiKeyLabel")}
        <Input
          id="provider-key"
          type="password"
          value={apiKey}
          onChange={(event) => onApiKey(event.target.value)}
          autoComplete="off"
          spellCheck={false}
          maxLength={500}
          className="mono"
        />
      </label>
    </>
  );
}

function ProviderForm({
  workspaceId,
  preset,
  onAdded,
}: {
  workspaceId: string;
  preset: ApiKeyPreset;
  onAdded: (providerId: string) => void;
}) {
  const { t } = useTranslation("onboarding");
  const [baseUrl, setBaseUrl] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [error, setError] = useState<string>();
  const queryClient = useQueryClient();
  const mutation = useMutation({
    mutationFn: (body: CreateProvider) =>
      api(
        `/api/workspaces/${encodeURIComponent(workspaceId)}/providers`,
        providerSchema,
        { body },
      ),
    onSuccess: async (provider) => {
      setApiKey("");
      setError(undefined);
      await queryClient.invalidateQueries({
        queryKey: ["providers", workspaceId],
      });
      onAdded(provider.id);
    },
  });
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(undefined);
    try {
      await mutation.mutateAsync(
        buildProviderBody({ preset, baseUrl, apiKey }),
      );
    } catch (failure) {
      setError(
        failure instanceof ApiError
          ? failure.message
          : failure instanceof Error
            ? failure.message
            : t("providers.testFailed"),
      );
    }
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <div className="flex flex-col gap-3 rounded-md border border-line bg-panel p-3.5">
        <ProviderFields
          preset={preset}
          baseUrl={baseUrl}
          apiKey={apiKey}
          onBaseUrl={setBaseUrl}
          onApiKey={setApiKey}
        />
        {error === undefined ? null : (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}
        <Button
          type="submit"
          variant="accent"
          size="lg"
          className="w-full"
          disabled={mutation.isPending || apiKey.trim() === ""}
        >
          {mutation.isPending ? t("providers.testing") : t("providers.submit")}
        </Button>
      </div>
    </form>
  );
}

/** The list to pick from, then what that choice needs to be added. */
function ProviderChooser({
  workspaceId,
  providers,
  choice,
  onChoice,
  onOpen,
}: {
  workspaceId: string;
  providers: Provider[];
  choice: Choice;
  onChoice: (choice: Choice) => void;
  onOpen: (providerId: string) => void;
}) {
  const own = providers.filter((entry) => !entry.lent);
  const subscription = (preset: Choice) =>
    preset === "chatgpt" || preset === "claude"
      ? own.find((entry) => entry.preset === preset)
      : undefined;
  const added = subscription(choice);
  /** A subscription is added once: picking it again opens its card. */
  function pick(next: Choice) {
    onChoice(next);
    const existing = subscription(next);
    if (existing !== undefined) onOpen(existing.id);
  }
  return (
    <>
      <ProviderPicker
        value={choice}
        configured={providers.map((entry) => entry.preset)}
        onChange={pick}
      />
      {added !== undefined ? null : choice === "chatgpt" ? (
        <ChatgptConnect workspaceId={workspaceId} onConnected={onOpen} />
      ) : choice === "claude" ? (
        <ClaudeSetup workspaceId={workspaceId} onConnected={onOpen} />
      ) : (
        <ProviderForm
          key={choice}
          workspaceId={workspaceId}
          preset={choice}
          onAdded={onOpen}
        />
      )}
      <ConfiguredProviders
        workspaceId={workspaceId}
        providers={own}
        onOpen={onOpen}
      />
      <LentAccounts workspaceId={workspaceId} />
    </>
  );
}

/** Whether at least one provider can answer: a pending login cannot yet. */
function useReady(providers: Provider[]): boolean {
  const chatgpt = providers.find((entry) => entry.preset === "chatgpt");
  const status = useSubscriptionStatus(chatgpt?.id);
  return (
    providers.some((entry) => entry.preset !== "chatgpt") ||
    status.data?.state === "connected"
  );
}

function ProviderSetup({
  workspaceId,
  step,
  onContinue,
}: {
  workspaceId: string;
  step: number | undefined;
  onContinue: () => void;
}) {
  const { t } = useTranslation("onboarding");
  const providers = useProviders(workspaceId);
  const [choice, setChoice] = useState<Choice>("opencode-go");
  const existing = providers.data ?? [];
  const [openId, setOpenId] = useState<string>();
  const open = existing.find((entry) => entry.id === openId);
  const ready = useReady(existing);

  return (
    <OnboardingLayout step={step} title={t("providers.titleOwned")} wide>
      {open === undefined ? (
        <ProviderChooser
          workspaceId={workspaceId}
          providers={existing}
          choice={choice}
          onChoice={setChoice}
          onOpen={setOpenId}
        />
      ) : (
        <>
          <Button
            variant="ghost"
            size="sm"
            className="self-start"
            onClick={() => setOpenId(undefined)}
          >
            <span aria-hidden="true">←</span>
            {t("providers.back")}
          </Button>
          <ConfiguredProviders workspaceId={workspaceId} providers={[open]} />
        </>
      )}
      {providers.isError ? (
        <p role="alert" className="text-sm text-danger">
          {t("providers.loadFailed")}
        </p>
      ) : null}
      <Button
        variant="secondary"
        size="sm"
        className="self-end"
        disabled={!ready}
        onClick={onContinue}
      >
        {t("providers.continue")}
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
        >
          <path d="M5 12h14M13 6l6 6-6 6" />
        </svg>
      </Button>
    </OnboardingLayout>
  );
}

/** The first run: before any workspace, in one's own space (D-209). */
export function FirstProvidersPage() {
  const navigate = useNavigate();
  const space = useSpace();
  if (space === undefined) return null;
  return (
    <ProviderSetup
      workspaceId={space.id}
      step={2}
      onContinue={() =>
        void navigate({
          to: "/welcome/$workspaceId/agent",
          params: { workspaceId: space.id },
        })
      }
    />
  );
}

/** The providers of a workspace added later, or of one reached from settings. */
export function ProvidersPage() {
  const { t } = useTranslation("onboarding");
  const params = useParams({ strict: false });
  const workspaceId = params.workspaceId ?? "";
  const navigate = useNavigate();
  if (workspaceId === "") {
    return (
      <OnboardingLayout step={undefined} title={t("providers.title")}>
        <p className="text-sm text-danger">{t("providers.missingWorkspace")}</p>
      </OnboardingLayout>
    );
  }
  return (
    <ProviderSetup
      workspaceId={workspaceId}
      step={undefined}
      onContinue={() =>
        void navigate({
          to: "/welcome/$workspaceId/agent",
          params: { workspaceId },
        })
      }
    />
  );
}
