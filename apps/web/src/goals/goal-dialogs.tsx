import type { CardDetail, GoalDetail } from "@felis/shared";
import { defaultGoalTurns } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { FormDialog } from "../app-views/form-dialog.tsx";
import { Icon } from "../kit/icon.tsx";
import { GoalFields } from "./goal-fields.tsx";
import {
  criterion,
  type GoalForm,
  goalBody,
  withDrafted,
} from "./goal-form.ts";
import { assigneeOf, inChargeOf, useGoalPeople } from "./goal-people.tsx";
import { useCreateGoal, useDraftGoal, useGoalAction } from "./goal-queries.ts";
import { isGoing, rootPart } from "./goal-state.ts";

/** Changes a goal, launched or not; under way, another agent takes it over first. */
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
  const { options } = useGoalPeople(workspaceId);
  const action = useGoalAction(workspaceId, goal.id);
  const part = rootPart(goal);
  const [form, setForm] = useState<GoalForm>(() => ({
    title: part.title,
    objective: part.objective,
    criteria: part.criteria.map((one) => criterion(one.text)),
    maxTurns: goal.maxTurns,
    effort: goal.effort,
    inCharge: inChargeOf(goal),
  }));
  const body = goalBody(form);
  const save = async () => {
    if (body === undefined) return;
    const { assignee, ...rest } = body;
    const going = isGoing(part.status);
    if (going && form.inCharge !== inChargeOf(goal)) {
      await action.mutateAsync({
        kind: "handOver",
        body: { from: part.memberId, assignee },
      });
    }
    await action.mutateAsync({ kind: "change", body: going ? rest : body });
    onClose();
  };
  return (
    <FormDialog
      single
      title={t("form.edit")}
      submitLabel={t("form.save")}
      canSubmit={body !== undefined}
      state={action}
      // A refusal shows in the dialog, through the action's own state.
      onSubmit={() => void save().catch(() => undefined)}
      onClose={onClose}
    >
      <GoalFields
        titled
        form={form}
        options={options}
        onChange={(patch) => setForm((now) => ({ ...now, ...patch }))}
      />
    </FormDialog>
  );
}

/** Opens the same form as before the launch, from the page of a goal under way. */
export function EditGoal(props: { workspaceId: string; goal: GoalDetail }) {
  const { t } = useTranslation("goals");
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="m-bt w-full"
        onClick={() => setOpen(true)}
      >
        {t("edit")}
      </button>
      {open ? (
        <EditGoalDialog {...props} onClose={() => setOpen(false)} />
      ) : null}
    </>
  );
}

/** The first agent or group already on the card takes the goal, else the first agent. */
function firstInCharge(
  card: CardDetail | undefined,
  options: { id: string }[],
): string {
  const keys = (card?.assignees ?? []).map((one) =>
    one.kind === "group" ? `group:${one.groupId}` : `member:${one.memberId}`,
  );
  return (
    keys.find((key) => options.some((one) => one.id === key)) ??
    options[0]?.id ??
    ""
  );
}

/**
 * A new goal, from a card or from nothing: its agent may write the criteria, never
 * the request itself; the human changes what they want, then launches it.
 */
export function NewGoalDialog({
  workspaceId,
  card,
  after,
  inCharge,
  onLaunched,
  onClose,
}: {
  workspaceId: string;
  card?: CardDetail;
  /** The reached goal whose result it goes on from. */
  after?: GoalDetail;
  /** Who takes it, as the list of the form names them. */
  inCharge?: string;
  onLaunched?: (goal: GoalDetail) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation("goals");
  const { groups, options } = useGoalPeople(workspaceId);
  const draft = useDraftGoal(workspaceId);
  const create = useCreateGoal(workspaceId);
  const [form, setForm] = useState<GoalForm>(() => ({
    title: card?.title ?? "",
    objective: card?.description || (card?.title ?? ""),
    criteria: [criterion()],
    maxTurns: after?.maxTurns ?? defaultGoalTurns,
    effort: after?.effort ?? null,
    inCharge: inCharge ?? firstInCharge(card, options),
  }));
  const body = goalBody(form);
  const assignee = assigneeOf(form.inCharge);
  const agentMemberId =
    assignee?.kind === "group"
      ? groups.find((one) => one.id === assignee.groupId)?.chiefMemberId
      : assignee?.memberId;
  const suggest = () => {
    if (!agentMemberId) return;
    const text = `${form.title}\n\n${form.objective}`.trim();
    draft.mutate(
      { text, agentMemberId, ...(after && { after: after.id }) },
      {
        onSuccess: (found) =>
          setForm((now) => ({
            ...now,
            criteria: withDrafted(now.criteria, found.criteria),
          })),
      },
    );
  };
  return (
    <FormDialog
      single
      title={t(after ? "follow.title" : card ? "make" : "new")}
      submitLabel={t("launch")}
      canSubmit={body !== undefined && !draft.isPending}
      state={{
        isPending: create.isPending,
        error: create.error ?? draft.error,
      }}
      onSubmit={() =>
        body &&
        create.mutate(
          {
            ...body,
            ...(card && { cardId: card.id }),
            ...(after && { after: after.id }),
          },
          {
            onSuccess: (made) => {
              onClose();
              onLaunched?.(made);
            },
          },
        )
      }
      onClose={onClose}
    >
      {after ? (
        <p className="m-gfrom">
          <Icon name="flag" />
          <span>{t("follow.from", { title: rootPart(after).title })}</span>
        </p>
      ) : null}
      <GoalFields
        follows={after !== undefined}
        form={form}
        options={options}
        suggest={{
          pending: draft.isPending,
          member: options.find(({ id }) => id === form.inCharge)?.face,
          disabled: !agentMemberId || !form.objective.trim(),
          run: suggest,
        }}
        onChange={(patch) => setForm((now) => ({ ...now, ...patch }))}
      />
    </FormDialog>
  );
}
