import { useNavigate } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSpace } from "../space/queries.ts";
import { Button } from "../ui/button.tsx";
import { OnboardingLayout } from "./onboarding-layout.tsx";
import { useWorkspaceForm, WorkspaceFields } from "./workspace-fields.tsx";
import { WorkspaceIntro } from "./workspace-intro.tsx";

function useToAgent() {
  const navigate = useNavigate();
  return (workspaceId: string) =>
    navigate({
      to: "/welcome/$workspaceId/agent",
      params: { workspaceId },
    });
}

function WorkspaceForm({ onBack }: { onBack: () => void }) {
  const { t } = useTranslation("onboarding");
  const toAgent = useToAgent();
  const form = useWorkspaceForm((workspace) => toAgent(workspace.id), {
    takeSpaceProviders: true,
  });
  const { mutation } = form;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    mutation.mutate();
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-5">
      <WorkspaceFields form={form} />
      {mutation.error === null ? null : (
        <p role="alert" className="text-sm text-danger">
          {mutation.error.message}
        </p>
      )}
      <div className="flex flex-col gap-2">
        <Button
          type="submit"
          variant="accent"
          size="lg"
          className="w-full"
          disabled={mutation.isPending || form.name.trim() === ""}
        >
          {mutation.isPending ? t("workspace.creating") : t("workspace.create")}
        </Button>
        <Button
          variant="ghost"
          className="w-full"
          disabled={mutation.isPending}
          onClick={onBack}
        >
          {t("workspace.back")}
        </Button>
      </div>
    </form>
  );
}

/** First what a workspace is, then, if wanted, the new one's name and look. */
export function WorkspacePage() {
  const { t } = useTranslation("onboarding");
  const toAgent = useToAgent();
  const space = useSpace();
  const [creating, setCreating] = useState(false);
  return (
    <OnboardingLayout
      step={3}
      title={creating ? t("workspace.formTitle") : t("workspace.title")}
      wide={creating ? true : "xl"}
    >
      {creating ? (
        <WorkspaceForm onBack={() => setCreating(false)} />
      ) : (
        <WorkspaceIntro
          canSkip={space !== undefined}
          onCreate={() => setCreating(true)}
          onSkip={() => space && void toAgent(space.id)}
        />
      )}
    </OnboardingLayout>
  );
}
