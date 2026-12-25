import {
  type Provider,
  type SubscriptionPreset,
  subscriptionPresetSchema,
} from "@felis/shared";
import { useEffect, useId, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ChatgptConnect } from "../onboarding/chatgpt-connect.tsx";
import { ProviderForm } from "../onboarding/provider-form.tsx";
import { type Choice, ProviderPicker } from "../onboarding/provider-picker.tsx";
import { Button } from "../ui/button.tsx";
import { CloseIcon } from "../ui/close-icon.tsx";
import { DitherCorner } from "../ui/dither-corner.tsx";
import { FreeSetup } from "./free-models.tsx";
import { ClaudeSetup } from "./subscription-connection.tsx";

export type AddProviderKind = "key" | SubscriptionPreset;

function firstChoice(kind: AddProviderKind | undefined): Choice {
  return kind === undefined || kind === "key" ? "opencode-go" : kind;
}

/** What the chosen provider needs to be added; a subscription is added once. */
function ChoiceSetup({
  workspaceId,
  choice,
  providers,
  onAdded,
}: {
  workspaceId: string;
  choice: Choice;
  providers: Provider[];
  onAdded: () => void;
}) {
  const { t } = useTranslation("onboarding");
  if (
    subscriptionPresetSchema.safeParse(choice).success &&
    providers.some((entry) => !entry.lent && entry.preset === choice)
  ) {
    return <p className="m-none">{t("providers.state.connected")}</p>;
  }
  if (choice === "chatgpt") {
    return <ChatgptConnect workspaceId={workspaceId} onConnected={onAdded} />;
  }
  if (choice === "opencode-free") {
    return <FreeSetup workspaceId={workspaceId} onConnected={onAdded} />;
  }
  if (choice === "claude") {
    return <ClaudeSetup workspaceId={workspaceId} onConnected={onAdded} />;
  }
  return (
    <ProviderForm
      key={choice}
      workspaceId={workspaceId}
      preset={choice}
      onAdded={onAdded}
    />
  );
}

/** The window to add an account: the first run's list and form, cancellable. */
export function AddProvider({
  workspaceId,
  providers,
  initialKind,
  onClose,
}: {
  workspaceId: string;
  providers: Provider[];
  initialKind?: AddProviderKind | undefined;
  onClose: () => void;
}) {
  const { t } = useTranslation("settings");
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [choice, setChoice] = useState<Choice>(firstChoice(initialKind));
  useEffect(() => {
    if (dialog.current?.open === false) dialog.current.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      onClose={(event) => event.target === event.currentTarget && onClose()}
      className="m-dbox relative m-auto max-h-[92dvh] w-[min(92vw,560px)] overflow-y-auto overflow-x-hidden p-0"
    >
      <DitherCorner />
      <div className="relative flex flex-col gap-[13px] px-[34px] py-[21px] max-sm:px-[21px]">
        <header className="flex items-center gap-2">
          <h2 id={titleId} className="h1 flex-1">
            {t("addProvider.title")}
          </h2>
          <button
            type="button"
            className="icon-btn"
            aria-label={t("addProvider.close")}
            onClick={onClose}
          >
            <CloseIcon />
          </button>
        </header>
        <ProviderPicker
          value={choice}
          configured={providers.map((entry) => entry.preset)}
          onChange={setChoice}
        />
        <ChoiceSetup
          workspaceId={workspaceId}
          choice={choice}
          providers={providers}
          onAdded={onClose}
        />
        <div className="flex justify-end">
          <Button variant="ghost" size="sm" onClick={onClose}>
            {t("addProvider.cancel")}
          </Button>
        </div>
      </div>
    </dialog>
  );
}
