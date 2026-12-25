import {
  type AgentAppearance,
  type ApplyProfile,
  agentDetailSchema,
  applyProfileSchema,
} from "@felis/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { AgentCat } from "../avatar/cat-avatar.tsx";
import { CatStudio } from "../avatar/cat-studio.tsx";
import { i18n } from "../i18n/i18n.ts";
import { Box } from "../kit/bits.tsx";
import { FieldRow } from "../kit/row.tsx";
import { ApiError, api } from "../lib/api.ts";
import { useHandleAvailability } from "../onboarding/queries.ts";
import { Button } from "../ui/button.tsx";
import { CardPan } from "./card-pan.tsx";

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

/** A name is not prose: no suggestion, no red line under it. */
const plain = { maxLength: 64, autoComplete: "off", spellCheck: false };

/** Whether a handle is free, said under its field; one's own needs no word. */
function useHandleNote(handle: string, current: string) {
  const { t } = useTranslation("chat");
  const available = useHandleAvailability(handle).data?.available;
  if (handle === current || available === undefined) {
    return { taken: false, note: undefined };
  }
  return {
    taken: !available,
    note: t(
      available
        ? "proposalForm.handleStatus.available"
        : "proposalForm.handleStatus.taken",
    ),
  };
}

function failureText(failure: unknown): string | undefined {
  if (failure === null) return undefined;
  if (failure instanceof ApiError) return failure.message;
  return i18n.t("chat:proposalForm.saveFailed");
}

function IdentityRows({
  name,
  handle,
  note,
  onName,
  onHandle,
}: {
  name: string;
  handle: string;
  note: string | undefined;
  onName: (name: string) => void;
  onHandle: (handle: string) => void;
}) {
  const { t } = useTranslation("chat");
  const id = useId();
  return (
    <Box>
      <FieldRow title={t("proposalForm.name")} htmlFor={`${id}-name`}>
        <input
          id={`${id}-name`}
          {...plain}
          value={name}
          onChange={(event) => onName(event.target.value)}
        />
      </FieldRow>
      <FieldRow
        title={t("proposalForm.handle")}
        text={note}
        htmlFor={`${id}-handle`}
      >
        <input
          id={`${id}-handle`}
          {...plain}
          value={handle}
          onChange={(event) =>
            onHandle(event.target.value.replace(/^@/, "").toLowerCase())
          }
        />
      </FieldRow>
    </Box>
  );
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
  const apply = useApply(agentId, onApplied);
  const body = applyProfileSchema.safeParse({
    name,
    handle,
    appearance,
    ...(messageId === undefined ? {} : { messageId }),
  });
  const { taken, note } = useHandleNote(handle, currentHandle);
  const error = failureText(apply.error);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (body.success) apply.mutate(body.data);
  }

  return (
    <CardPan
      wide={studio}
      label={t("proposalForm.label")}
      lead={<AgentCat agent={{ handle, appearance }} size={44} still />}
      title={name}
      text={`@${handle}`}
      hue={appearance.hue}
    >
      <form onSubmit={submit} aria-label={t("proposalForm.label")}>
        <IdentityRows
          name={name}
          handle={handle}
          note={body.success ? note : t("proposalForm.handleHint")}
          onName={setName}
          onHandle={setHandle}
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
          <p role="alert" className="text-danger!">
            {error}
          </p>
        )}
        <div className="m-cks">
          <Button
            type="submit"
            variant="accent"
            disabled={!body.success || taken || apply.isPending}
          >
            {apply.isPending
              ? t("proposalForm.applying")
              : t("proposalForm.apply")}
          </Button>
          <Button
            variant="secondary"
            onClick={() => setStudio((open) => !open)}
          >
            {studio
              ? t("proposalForm.closeStudio")
              : t("proposalForm.openStudio")}
          </Button>
        </div>
      </form>
    </CardPan>
  );
}
