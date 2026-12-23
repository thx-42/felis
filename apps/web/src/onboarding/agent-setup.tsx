import { type Birth, birthResponseSchema, birthSchema } from "@felis/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ModelPicker } from "../agents/model-picker.tsx";
import { i18n } from "../i18n/i18n.ts";
import { ApiError, api } from "../lib/api.ts";
import { useAiSettings } from "../settings/ai-queries.ts";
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
  const preferred = useAiSettings(workspaceId).data?.settings.defaultModel;
  const [picked, setPicked] = useState<{ provider: string; model: string }>();
  const [personal, setPersonal] = useState(personalOnly);
  // The space's own choice, until someone picks another.
  const model = picked ?? preferred ?? { provider: "", model: "" };
  const choice = { ...model, personal };
  const birth = useBirth(workspaceId, onBorn);
  const body = birthSchema.safeParse(choice);
  const error = failureText(birth.error);
  return (
    <div className="m-form">
      <p className="t3 text-sm">{t("agent.next")}</p>
      {personalOnly ? null : (
        <KindChoice personal={choice.personal} onChange={setPersonal} />
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <ModelPicker
          workspaceId={workspaceId}
          provider={choice.provider}
          model={choice.model}
          onChange={(patch) => setPicked({ ...model, ...patch })}
        />
      </div>
      {error === undefined ? null : (
        <p role="alert" className="m-error">
          {error}
        </p>
      )}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        {onCancel === undefined ? null : (
          <button type="button" className="m-bt sm:mr-auto" onClick={onCancel}>
            {t("agent.cancel")}
          </button>
        )}
        <button
          type="button"
          className="m-bt m-go"
          disabled={!body.success || birth.isPending}
          onClick={() => body.success && birth.mutate(body.data)}
        >
          {birth.isPending ? t("agent.creating") : t("agent.submit")}
        </button>
      </div>
    </div>
  );
}
