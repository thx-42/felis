import type { CardDetail, GoalDetail } from "@felis/shared";
import { defaultGoalTurns } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog } from "../app-views/form-dialog.tsx";
import { useSidebar } from "../app-views/queries.ts";
import { useOrg } from "../org/org-queries.ts";
import {
  assigneeOf,
  criterion,
  GoalFields,
  type GoalForm,
  goalBody,
  inChargeOptions,
} from "./goal-fields.tsx";
import { useCreateGoal, useDraftGoal, useGoalAction } from "./goal-queries.ts";
import { rootPart } from "./goal-state.ts";

function usePeople(workspaceId: string) {
  const members = useSidebar(workspaceId).data?.members ?? [];
  const groups = useOrg(workspaceId).data?.groups ?? [];
  return { groups, options: inChargeOptions(members, groups) };
}

/** Changes a goal before it is launched. */
export function EditGoalDialog({
  workspaceId,
  goal,
  onClose,
}: {
  workspaceId: string;
  goal: GoalDetail;
  onClose: () => void;
}) {
  const { t } = useTranslation("goals");
  const { options } = usePeople(workspaceId);
  const action = useGoalAction(workspaceId, goal.id);
  const part = rootPart(goal);
  const [form, setForm] = useState<GoalForm>(() => ({
    title: part.title,
    objective: part.objective,
    criteria: part.criteria.map((one) => criterion(one.text)),
    maxTurns: goal.maxTurns,
    inCharge: goal.groupId
      ? `group:${goal.groupId}`
      : `member:${part.memberId}`,
  }));
  const body = goalBody(form);
  return (
    <FormDialog
      wide
      title={t("form.edit")}
      submitLabel={t("form.save")}
      canSubmit={body !== undefined}
      state={action}
      onSubmit={() =>
        body && action.mutate({ kind: "change", body }, { onSuccess: onClose })
      }
      onClose={onClose}
    >
      <GoalFields
        form={form}
        options={options}
        onChange={(patch) => setForm((now) => ({ ...now, ...patch }))}
      />
    </FormDialog>
  );
}

/** The first agent or group already on the card takes the goal. */
function firstInCharge(card: CardDetail, options: { id: string }[]): string {
  const keys = card.assignees.map((one) =>
    one.kind === "group" ? `group:${one.groupId}` : `member:${one.memberId}`,
  );
  return keys.find((key) => options.some((one) => one.id === key)) ?? "";
}

/**
 * A card becomes a goal: its agent suggests the criteria, the human changes
 * what they want, then launches it.
 */
export function NewGoalDialog({
  workspaceId,
  card,
  onClose,
}: {
  workspaceId: string;
  card: CardDetail;
  onClose: () => void;
}) {
  const { t } = useTranslation("goals");
  const { groups, options } = usePeople(workspaceId);
  const draft = useDraftGoal(workspaceId);
  const create = useCreateGoal(workspaceId);
  const [form, setForm] = useState<GoalForm>(() => ({
    title: card.title,
    objective: card.description || card.title,
    criteria: [criterion()],
    maxTurns: defaultGoalTurns,
    inCharge: firstInCharge(card, options),
  }));
  const body = goalBody(form);
  const assignee = assigneeOf(form.inCharge);
  const agentMemberId =
    assignee?.kind === "group"
      ? groups.find((one) => one.id === assignee.groupId)?.chiefMemberId
      : assignee?.memberId;
  const suggest = () => {
    if (!agentMemberId) return;
    const text = `${form.title}\n\n${form.objective}`;
    draft.mutate(
      { text, agentMemberId },
      {
        onSuccess: (found) =>
          setForm((now) => ({
            ...now,
            objective: found.objective,
            criteria: found.criteria.map(criterion),
          })),
      },
    );
  };
  return (
    <FormDialog
      wide
      title={t("make")}
      submitLabel={t("launch")}
      canSubmit={body !== undefined && !draft.isPending}
      state={{
        isPending: create.isPending,
        error: create.error ?? draft.error,
      }}
      extra={
        <button
          type="button"
          className="btn"
          disabled={!agentMemberId || draft.isPending}
          onClick={suggest}
        >
          {t(draft.isPending ? "form.suggesting" : "form.suggest")}
        </button>
      }
      onSubmit={() =>
        body &&
        create.mutate({ ...body, cardId: card.id }, { onSuccess: onClose })
      }
      onClose={onClose}
    >
      <GoalFields
        form={form}
        options={options}
        onChange={(patch) => setForm((now) => ({ ...now, ...patch }))}
      />
    </FormDialog>
  );
}
