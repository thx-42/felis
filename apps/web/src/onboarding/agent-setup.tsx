import { type Birth, birthResponseSchema, birthSchema } from "@felis/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ModelPicker } from "../agents/model-picker.tsx";
import { i18n } from "../i18n/i18n.ts";
import { ApiError, api } from "../lib/api.ts";
import { ModelLabel } from "../models/model-label.tsx";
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

const steps = ["talk", "proposal", "ready"] as const;

/** What comes after the button, so that nobody presses it blindly. */
function NextSteps() {
  const { t } = useTranslation("onboarding");
  return (
    <ol className="m-nexts">
      {steps.map((step) => (
        <li key={step}>
          <b>{t(`agent.steps.${step}.title`)}</b>
          <span>{t(`agent.steps.${step}.text`)}</span>
        </li>
      ))}
    </ol>
  );
}

type Model = { provider: string; model: string };

/** The space's usual model in one line; the two lists only when wanted. */
function ThinksWith({
  workspaceId,
  model,
  usual,
  onChange,
}: {
  workspaceId: string;
  model: Model;
  usual: boolean;
  onChange: (model: Model) => void;
}) {
  const { t } = useTranslation("onboarding");
  const [choosing, setChoosing] = useState(false);
  if (usual && !choosing) {
    return (
      <p className="m-thinks">
        <span>{t("agent.thinksWith")}</span>
        <ModelLabel model={model.model} />
        <button
          type="button"
          className="m-lk2"
          onClick={() => setChoosing(true)}
        >
          {t("agent.changeModel")}
        </button>
      </p>
    );
  }
  return (
    <div className="grid gap-[13px] sm:grid-cols-2">
      <ModelPicker
        workspaceId={workspaceId}
        provider={model.provider}
        model={model.model}
        onChange={(patch) => onChange({ ...model, ...patch })}
      />
    </div>
  );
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
  const settings = useAiSettings(workspaceId);
  const preferred = settings.data?.settings.defaultModel;
  const [picked, setPicked] = useState<Model>();
  const [personal, setPersonal] = useState(personalOnly);
  // The space's own choice, until someone picks another.
  const model = picked ?? preferred ?? { provider: "", model: "" };
  const choice = { ...model, personal };
  const birth = useBirth(workspaceId, onBorn);
  const body = birthSchema.safeParse(choice);
  const error = failureText(birth.error);
  return (
    <div className="m-form">
      <p className="t2 text-sm">{t("agent.intro")}</p>
      {personalOnly ? null : (
        <KindChoice personal={choice.personal} onChange={setPersonal} />
      )}
      <NextSteps />
      {settings.isPending ? null : (
        <ThinksWith
          workspaceId={workspaceId}
          model={model}
          usual={preferred != null}
          onChange={setPicked}
        />
      )}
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
