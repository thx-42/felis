import {
  type AgentAppearance,
  type AgentCard,
  type ApplyAgentCard,
  applyAgentCardSchema,
  createAgentResponseSchema,
  type Effort,
  type FixedEffort,
  randomAppearance,
} from "@felis/shared";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { EffortRows } from "../agents/effort-picker.tsx";
import { ModelRows } from "../agents/model-picker.tsx";
import { useAgent } from "../agents/queries.ts";
import { AgentCat } from "../avatar/cat-avatar.tsx";
import { Box } from "../kit/bits.tsx";
import { Switch } from "../kit/controls.tsx";
import { FieldRow, Row } from "../kit/row.tsx";
import { api } from "../lib/api.ts";
import { useHandleAvailability } from "../onboarding/queries.ts";
import { Button } from "../ui/button.tsx";
import { Select } from "../ui/select.tsx";
import { CardDone, CardError, CardPan } from "./card-pan.tsx";

type Props = {
  card: AgentCard;
  workspaceId: string;
  messageId: string;
  /** The agent that proposed it: its model is the default one. */
  proposerAgentId: string | undefined;
};

type Draft = {
  name: string;
  handle: string;
  title: string;
  description: string;
  instructions: string;
  appearance: AgentAppearance;
  provider: string;
  model: string;
  effort: Effort | "";
  effortMax: FixedEffort;
  computer: boolean;
  access: "ask" | "full";
};

function useCreate(workspaceId: string, messageId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: ApplyAgentCard) =>
      api(
        `/api/workspaces/${encodeURIComponent(workspaceId)}/agent-cards/${encodeURIComponent(messageId)}`,
        createAgentResponseSchema,
        { body },
      ),
    onSettled: () => queryClient.invalidateQueries(),
  });
}

function bodyOf(draft: Draft) {
  const { effort, effortMax, title, ...rest } = draft;
  return applyAgentCardSchema.safeParse({
    ...rest,
    ...(title.trim() === "" ? {} : { title: title.trim() }),
    ...(effort === "" ? {} : { effort }),
    ...(effort === "auto" ? { effortMax } : {}),
  });
}

type FieldsProps = {
  draft: Draft;
  set: (patch: Partial<Draft>) => void;
};

function Powers({ draft, set }: FieldsProps) {
  const { t } = useTranslation("chat");
  return (
    <>
      <Row
        title={t("agentCard.computer")}
        aside={
          <Switch
            label={t("agentCard.computer")}
            checked={draft.computer}
            onChange={(computer) => set({ computer })}
          />
        }
      />
      {draft.computer ? (
        <Row
          title={t("agentCard.access")}
          aside={
            <Select
              label={t("agentCard.access")}
              value={draft.access}
              className="m-stsel"
              options={[
                { id: "ask", label: t("agentCard.accessAsk") },
                { id: "full", label: t("agentCard.accessFull") },
              ]}
              onChange={(id) => set({ access: id === "ask" ? "ask" : "full" })}
            />
          }
        />
      ) : null}
    </>
  );
}

/** Who the agent is, and what it is told. */
function Fields({ draft, set, taken }: FieldsProps & { taken: boolean }) {
  const { t } = useTranslation("chat");
  const id = useId();
  const line = (
    key: "name" | "handle" | "description",
    maxLength: number,
    text?: string,
  ) => (
    <FieldRow title={t(`agentCard.${key}`)} text={text} htmlFor={id + key}>
      <input
        id={id + key}
        value={draft[key]}
        maxLength={maxLength}
        autoComplete="off"
        spellCheck={false}
        onChange={({ target: { value } }) =>
          set({
            [key]:
              key === "handle" ? value.replace(/^@/, "").toLowerCase() : value,
          })
        }
      />
    </FieldRow>
  );
  return (
    <Box>
      {line("name", 64)}
      {line("handle", 32, taken ? t("agentCard.handleTaken") : undefined)}
      {line("description", 120)}
      <FieldRow
        tall
        title={t("agentCard.instructions")}
        htmlFor={`${id}instructions`}
      >
        <textarea
          id={`${id}instructions`}
          rows={6}
          value={draft.instructions}
          maxLength={20000}
          onChange={(event) => set({ instructions: event.target.value })}
        />
      </FieldRow>
    </Box>
  );
}

/** The agent as proposed, every part of it editable until a human accepts. */
export function AgentCardView({
  card,
  workspaceId,
  messageId,
  proposerAgentId,
}: Props) {
  const { t } = useTranslation("chat");
  const proposer = useAgent(proposerAgentId).data?.file.header;
  const [edits, setEdits] = useState<Partial<Draft>>({});
  const draft: Draft = {
    name: card.name,
    handle: card.handle,
    title: card.title ?? "",
    description: card.description,
    instructions: card.instructions,
    appearance: card.appearance,
    provider: card.provider ?? proposer?.provider ?? "",
    model: card.model ?? proposer?.model ?? "",
    effort: card.effort ?? "",
    effortMax: "high",
    computer: card.computer,
    access: card.access,
    ...edits,
  };
  const set = (patch: Partial<Draft>) => setEdits({ ...edits, ...patch });
  const create = useCreate(workspaceId, messageId);
  const availability = useHandleAvailability(draft.handle);
  const body = bodyOf(draft);
  const taken = availability.data?.available === false;
  if (card.createdHandle) {
    return (
      <CardDone>
        {t("agentCard.created", { handle: card.createdHandle })}
      </CardDone>
    );
  }
  return (
    <CardPan
      wide
      hue={draft.appearance.hue}
      lead={
        <button
          type="button"
          title={t("agentCard.reroll")}
          aria-label={t("agentCard.reroll")}
          onClick={() => set({ appearance: randomAppearance() })}
          className="m-rr8"
        >
          <AgentCat agent={draft} size={56} still />
        </button>
      }
      title={t("agentCard.title", { name: draft.name })}
      text={card.reason}
    >
      <Fields draft={draft} set={set} taken={taken} />
      <Box>
        <ModelRows
          workspaceId={workspaceId}
          provider={draft.provider}
          model={draft.model}
          onChange={set}
        />
        <EffortRows
          effort={draft.effort}
          effortMax={draft.effortMax}
          onChange={set}
        />
        <Powers draft={draft} set={set} />
      </Box>
      <CardError error={create.error} />
      <Button
        variant="accent"
        className="justify-self-start"
        disabled={!body.success || taken || create.isPending}
        onClick={() => body.success && create.mutate(body.data)}
      >
        {create.isPending ? t("agentCard.creating") : t("agentCard.create")}
      </Button>
    </CardPan>
  );
}
