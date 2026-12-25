import type {
  AgentAppearance,
  AgentStatus,
  Effort,
  FixedEffort,
  IdleReviewMode,
  InitiativeWhen,
  MemoryRoom,
  UpdateAgent,
} from "@felis/shared";

export type AgentForm = {
  name: string;
  title: string;
  description: string;
  provider: string;
  model: string;
  /** "" keeps the model's default. */
  effort: Effort | "";
  effortMax: FixedEffort;
  idleReview: IdleReviewMode;
  /** Null: any quiet time. */
  initiativeWhen: InitiativeWhen | null;
  quietNights: boolean;
  memoryRoom: MemoryRoom;
  statusShown: AgentStatus;
  statusNote: string;
  body: string;
  appearance: AgentAppearance;
};

/** Turns the edit form into the exact body PUT /api/agents/:id expects. */
export function buildUpdateInput(form: AgentForm): UpdateAgent {
  const { effort, effortMax, ...rest } = form;
  return {
    ...rest,
    ...(effort === "" ? {} : { effort }),
    ...(effort === "auto" ? { effortMax } : {}),
    name: form.name.trim(),
    title: form.title.trim(),
    statusNote: form.statusNote.trim(),
    description: form.description.trim(),
  };
}
