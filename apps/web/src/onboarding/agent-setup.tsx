import { type Birth, birthResponseSchema, birthSchema } from "@felis/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ModelPicker } from "../agents/model-picker.tsx";
import { i18n } from "../i18n/i18n.ts";
import { ApiError, api } from "../lib/api.ts";
import { Button } from "../ui/button.tsx";
import { KindChoice } from "./kind-choice.tsx";

function failureText(failure: Error | null): string | undefined {
  if (failure === null) return undefined;
  if (failure instanceof ApiError) return failure.message;
  return i18n.t("onboarding:agent.createFailed");
}

function useBirth(workspaceId: string, onBorn: (threadId: string) => unknown) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: Birth) =>
      api(
        `/api/workspaces/${encodeURIComponent(workspaceId)}/agents/birth`,
        birthResponseSchema,
        { body },
      ),
    onSuccess: async ({ threadId }) => {
      await queryClient.invalidateQueries();
      await onBorn(threadId);
    },
  });
}

/** All an agent needs before it can talk: whose it is, and what it thinks with. */
export function AgentSetup({
  workspaceId,
  onBorn,
  onCancel,
  personalOnly = false,
}: {
  workspaceId: string;
  onBorn: (threadId: string) => unknown;
  /** In one's own space, where an agent can only be one's own. */
  personalOnly?: boolean;
  /** Absent for the very first agent, which there is no doing without. */
  onCancel?: (() => void) | undefined;
}) {
  const { t } = useTranslation("onboarding");
  const [choice, setChoice] = useState({
    provider: "",
    model: "",
    personal: personalOnly,
  });
  const birth = useBirth(workspaceId, onBorn);
  const body = birthSchema.safeParse(choice);
  const error = failureText(birth.error);
  return (
    <div className="flex flex-col gap-4 sm:gap-5">
      <p className="t3 text-[13px]">{t("agent.next")}</p>
      {personalOnly ? null : (
        <KindChoice
          personal={choice.personal}
          onChange={(personal) => setChoice((now) => ({ ...now, personal }))}
        />
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <ModelPicker
          workspaceId={workspaceId}
          provider={choice.provider}
          model={choice.model}
          onChange={(patch) => setChoice((now) => ({ ...now, ...patch }))}
        />
      </div>
      {error === undefined ? null : (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        {onCancel === undefined ? null : (
          <Button
            variant="ghost"
            size="lg"
            className="w-full sm:mr-auto sm:w-auto"
            onClick={onCancel}
          >
            {t("agent.cancel")}
          </Button>
        )}
        <Button
          variant="accent"
          size="lg"
          className="w-full sm:w-auto"
          disabled={!body.success || birth.isPending}
          onClick={() => body.success && birth.mutate(body.data)}
        >
          {birth.isPending ? t("agent.creating") : t("agent.submit")}
        </Button>
      </div>
    </div>
  );
}
