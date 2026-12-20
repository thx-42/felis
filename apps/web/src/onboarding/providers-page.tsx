import type { Provider } from "@felis/shared";
import { useNavigate, useParams } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { LentAccounts } from "../settings/lent-accounts.tsx";
import { ClaudeSetup } from "../settings/subscription-connection.tsx";
import { useSubscriptionStatus } from "../settings/subscription-queries.ts";
import { useSpace } from "../space/queries.ts";
import { Button } from "../ui/button.tsx";
import { ChatgptConnect } from "./chatgpt-connect.tsx";
import { ConfiguredProviders } from "./configured-providers.tsx";
import { OnboardingLayout } from "./onboarding-layout.tsx";
import { ProviderForm } from "./provider-form.tsx";
import { type Choice, ProviderPicker } from "./provider-picker.tsx";
import { useProviders } from "./queries.ts";

/** The list to pick from, then what that choice needs to be added. */
function ProviderChooser({
  workspaceId,
  providers,
  choice,
  onChoice,
  onOpen,
  onAdded,
}: {
  workspaceId: string;
  providers: Provider[];
  choice: Choice;
  onChoice: (choice: Choice) => void;
  onOpen: (providerId: string) => void;
  onAdded: () => void;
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
          onAdded={onAdded}
          submitVariant="secondary"
        />
      )}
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

function BackToProviders({ onClick }: { onClick: () => void }) {
  const { t } = useTranslation("onboarding");
  return (
    <Button variant="ghost" size="sm" className="self-start" onClick={onClick}>
      <span aria-hidden="true">←</span>
      {t("providers.back")}
    </Button>
  );
}

function ProviderList({
  workspaceId,
  providers,
  onOpen,
}: {
  workspaceId: string;
  providers: Provider[];
  onOpen: (providerId: string) => void;
}) {
  const { t } = useTranslation("onboarding");
  return (
    <>
      <p className="t2 text-sm">{t("providers.linkedHint")}</p>
      <ConfiguredProviders
        workspaceId={workspaceId}
        providers={providers}
        onOpen={onOpen}
      />
    </>
  );
}

function AddAnother({ onClick }: { onClick: () => void }) {
  const { t } = useTranslation("onboarding");
  return (
    <Button
      variant="ghost"
      size="sm"
      className="-mt-1 self-start"
      onClick={onClick}
    >
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        aria-hidden="true"
      >
        <path d="M12 5v14M5 12h14" />
      </svg>
      {t("providers.addAnother")}
    </Button>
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
  const own = existing.filter((entry) => !entry.lent);
  const [openId, setOpenId] = useState<string>();
  const [adding, setAdding] = useState(false);
  const open = existing.find((entry) => entry.id === openId);
  const ready = useReady(existing);
  const showingList = open === undefined && own.length > 0 && !adding;
  const backTo = () => {
    setOpenId(undefined);
    setAdding(false);
  };
  const openDetail = (providerId: string) => {
    setOpenId(providerId);
    setAdding(false);
  };

  return (
    <OnboardingLayout step={step} title={t("providers.titleOwned")} wide>
      {open !== undefined ? (
        <>
          <BackToProviders onClick={backTo} />
          <ConfiguredProviders workspaceId={workspaceId} providers={[open]} />
        </>
      ) : showingList ? (
        <ProviderList
          workspaceId={workspaceId}
          providers={own}
          onOpen={openDetail}
        />
      ) : (
        <>
          {own.length > 0 ? <BackToProviders onClick={backTo} /> : null}
          <ProviderChooser
            workspaceId={workspaceId}
            providers={existing}
            choice={choice}
            onChoice={setChoice}
            onOpen={openDetail}
            onAdded={backTo}
          />
        </>
      )}
      {providers.isError ? (
        <p role="alert" className="text-sm text-danger">
          {t("providers.loadFailed")}
        </p>
      ) : null}
      {open === undefined ? <LentAccounts workspaceId={workspaceId} /> : null}
      {showingList ? <AddAnother onClick={() => setAdding(true)} /> : null}
      <Button
        variant="accent"
        size="lg"
        className="w-full"
        disabled={!ready}
        onClick={onContinue}
      >
        {t("providers.continue")}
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
