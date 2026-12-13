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

const steps = ["model", "talk", "accept"] as const;

/** What happens between now and the agent's first day, in three short steps. */
function Steps() {
  const { t } = useTranslation("onboarding");
  return (
    <ol className="flex items-center gap-2.5 rounded-md border border-line bg-panel px-3.5 py-3">
      {steps.map((step, index) => (
        <li key={step} className="contents">
          {index === 0 ? null : (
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
              className="t3 flex-none"
            >
              <path d="M5 12h14M13 6l6 6-6 6" />
            </svg>
          )}
          <span className="flex flex-1 items-center gap-2">
            <span className="num grid size-[22px] flex-none place-items-center rounded-full border border-line-2 bg-raised text-[11px]">
              {index + 1}
            </span>
            <span className="t2 text-xs leading-tight">
              {t(`agent.steps.${step}`)}
            </span>
          </span>
        </li>
      ))}
    </ol>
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
  const [choice, setChoice] = useState({
    provider: "",
    model: "",
    personal: personalOnly,
  });
  const birth = useBirth(workspaceId, onBorn);
  const body = birthSchema.safeParse(choice);
  const error = failureText(birth.error);
  return (
    <div className="flex flex-col gap-5">
      <Steps />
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
      <div className="flex flex-wrap items-center justify-between gap-2">
        {onCancel === undefined ? (
          <span />
        ) : (
          <Button variant="ghost" size="lg" onClick={onCancel}>
            {t("agent.cancel")}
          </Button>
        )}
        <Button
          variant="accent"
          size="lg"
          disabled={!body.success || birth.isPending}
          onClick={() => body.success && birth.mutate(body.data)}
        >
          {birth.isPending ? t("agent.creating") : t("agent.submit")}
        </Button>
      </div>
    </div>
  );
}
