import {
  type AgentAppearance,
  type ApplyProfile,
  agentDetailSchema,
  applyProfileSchema,
} from "@felis/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { CatStudio } from "../avatar/cat-studio.tsx";
import { i18n } from "../i18n/i18n.ts";
import { ApiError, api } from "../lib/api.ts";
import { useHandleAvailability } from "../onboarding/queries.ts";
import { Button } from "../ui/button.tsx";
import { Input } from "../ui/input.tsx";

type Identity = { name: string; handle: string; appearance: AgentAppearance };

function useApply(agentId: string, onApplied: () => void) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: ApplyProfile) =>
      api(
        `/api/agents/${encodeURIComponent(agentId)}/profile`,
        agentDetailSchema,
        { body },
      ),
    onSuccess: async () => {
      await queryClient.invalidateQueries();
      onApplied();
    },
  });
}

type HandleStatus = "current" | "checking" | "available" | "taken";

function handleStatus(
  handle: string,
  current: string,
  available?: boolean,
): HandleStatus {
  if (handle === current) return "current";
  if (available === undefined) return "checking";
  return available ? "available" : "taken";
}

function Field({
  label,
  value,
  note,
  onChange,
}: {
  label: string;
  value: string;
  note?: string | undefined;
  onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <label htmlFor={id} className="field label">
      {label}
      <Input
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        maxLength={64}
        autoComplete="off"
        spellCheck={false}
        className="font-normal text-ink"
      />
      {note ? (
        <span role="status" className="t3 text-xs font-normal">
          {note}
        </span>
      ) : null}
    </label>
  );
}

function failureText(failure: unknown): string | undefined {
  if (failure === null) return undefined;
  if (failure instanceof ApiError) return failure.message;
  return i18n.t("chat:proposalForm.saveFailed");
}

/** An agent's identity, editable, saved only when the human says so. */
export function ProposalForm({
  agentId,
  currentHandle,
  initial,
  messageId,
  onApplied,
}: {
  agentId: string;
  currentHandle: string;
  initial: Identity;
  messageId?: string;
  onApplied: () => void;
}) {
  const { t } = useTranslation("chat");
  const [name, setName] = useState(initial.name);
  const [handle, setHandle] = useState(initial.handle);
  const [appearance, setAppearance] = useState(initial.appearance);
  const [studio, setStudio] = useState(false);
  const availability = useHandleAvailability(handle);
  const apply = useApply(agentId, onApplied);
  const body = applyProfileSchema.safeParse({
    name,
    handle,
    appearance,
    ...(messageId === undefined ? {} : { messageId }),
  });
  const status = handleStatus(
    handle,
    currentHandle,
    availability.data?.available,
  );
  const statusNote =
    status === "available"
      ? t("proposalForm.handleStatus.available")
      : status === "taken"
        ? t("proposalForm.handleStatus.taken")
        : undefined;
  const error = failureText(apply.error);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (body.success) apply.mutate(body.data);
  }

  return (
    <form
      onSubmit={submit}
      aria-label={t("proposalForm.label")}
      className={`card mt-2 flex flex-col gap-3 p-4 ${studio ? "max-w-4xl" : "max-w-xl"}`}
    >
      <Field label={t("proposalForm.name")} value={name} onChange={setName} />
      <Field
        label={t("proposalForm.handle")}
        value={handle}
        note={body.success ? statusNote : t("proposalForm.handleHint")}
        onChange={(value) => setHandle(value.replace(/^@/, "").toLowerCase())}
      />
      {studio ? (
        <CatStudio
          seed={handle}
          kind="agent"
          appearance={appearance}
          onChange={setAppearance}
        />
      ) : null}
      {error === undefined ? null : (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button
          type="submit"
          variant="accent"
          disabled={!body.success || status === "taken" || apply.isPending}
        >
          {apply.isPending
            ? t("proposalForm.applying")
            : t("proposalForm.apply")}
        </Button>
        <Button variant="ghost" onClick={() => setStudio((open) => !open)}>
          {studio
            ? t("proposalForm.closeStudio")
            : t("proposalForm.openStudio")}
        </Button>
      </div>
    </form>
  );
}
