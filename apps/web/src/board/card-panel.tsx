import type { CardDetail, GoalStatus, UpdateCard } from "@felis/shared";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSidebar } from "../app-views/queries.ts";
import { CardSessions } from "../code/card-sessions.tsx";
import { CardGoal } from "../goals/card-goal.tsx";
import { Segmented } from "../kit/controls.tsx";
import { Sheet } from "../kit/sheet.tsx";
import { isComposing } from "../lib/composing.ts";
import { useOrg } from "../org/org-queries.ts";
import { errorText } from "../settings/errors.ts";
import {
  useBoard,
  useCard,
  useChangeCard,
  useDeleteCard,
} from "./board-queries.ts";
import { CardActivity } from "./card-activity.tsx";
import { CardAssignees } from "./card-assignees.tsx";
import { CardDescription } from "./card-description.tsx";
import { CardDue, useWorkspaceTimezone } from "./card-due.tsx";
import { CardEnd, CommentForm } from "./card-panel-footer.tsx";

/** The card's name, written over on the spot. */
function Title({
  card,
  onRename,
}: {
  card: CardDetail;
  onRename: (title: string) => void;
}) {
  const { t } = useTranslation("rooms");
  const [title, setTitle] = useState(card.title);
  useEffect(() => setTitle(card.title), [card.title]);
  const save = () => {
    const next = title.trim();
    setTitle(next || card.title);
    if (next && next !== card.title) onRename(next);
  };
  return (
    <textarea
      className="m-titled"
      rows={1}
      value={title}
      maxLength={200}
      aria-label={t("board.card.title")}
      onChange={(event) => setTitle(event.target.value.replaceAll("\n", " "))}
      onBlur={save}
      onKeyDown={(event) => {
        if (isComposing(event) || event.key !== "Enter") return;
        event.preventDefault();
        event.currentTarget.blur();
      }}
    />
  );
}

/** Refused or stopped, a goal gives its card back to the board. */
const isFree = (status: GoalStatus) =>
  status === "refused" || status === "stopped";

type Change = ReturnType<typeof useChangeCard>;

/** What was said on the card, and a word to add. */
function Comments({
  workspaceId,
  card,
  comment,
}: {
  workspaceId: string;
  card: CardDetail;
  comment: Change;
}) {
  const { t } = useTranslation("rooms");
  const members = useSidebar(workspaceId).data?.members ?? [];
  const groups = useOrg(workspaceId).data?.groups ?? [];
  return (
    <section className="m-tdr">
      <h3 className="m-sub">{t("board.card.activity.title")}</h3>
      <div className="m-tda">
        <CardActivity {...{ members, groups }} activity={card.activity} />
      </div>
      <CommentForm
        pending={comment.isPending}
        onSend={(body, onSent) =>
          comment.mutate(
            { kind: "comment", cardId: card.id, body: { body } },
            { onSuccess: onSent },
          )
        }
      />
    </section>
  );
}

function Content({
  workspaceId,
  card,
  change,
  onGoal,
  onDraft,
}: {
  workspaceId: string;
  card: CardDetail;
  change: Change;
  onGoal: () => void;
  onDraft: (draft: string | null) => void;
}) {
  const { t } = useTranslation("rooms");
  const board = useBoard(workspaceId, card.boardId).data;
  const members = useSidebar(workspaceId).data?.members ?? [];
  const groups = useOrg(workspaceId).data?.groups ?? [];
  const timezone = useWorkspaceTimezone(workspaceId);
  const update = (body: UpdateCard) =>
    change.mutate({ kind: "update", cardId: card.id, body });
  return (
    <>
      <Segmented
        className="flex!"
        label={t("board.card.column")}
        value={card.columnId}
        options={(board?.columns ?? []).map(({ id, name }) => ({
          id,
          label: name,
        }))}
        onChange={(columnId) =>
          columnId === card.columnId
            ? undefined
            : update({ move: { columnId, index: Number.MAX_SAFE_INTEGER } })
        }
      />
      <CardDescription
        description={card.description}
        onChange={(description) => update({ description })}
        onDraft={onDraft}
      />
      <CardDue
        dueDate={card.dueDate ?? null}
        timezone={timezone}
        disabled={change.isPending}
        onChange={(dueDate) => update({ dueDate })}
      />
      <CardAssignees
        {...{ members, groups }}
        assignees={card.assignees}
        disabled={change.isPending}
        onChange={(assignees) => update({ assignees })}
      />
      <CardGoal workspaceId={workspaceId} card={card} onLaunched={onGoal} />
      <CardSessions workspaceId={workspaceId} card={card} />
    </>
  );
}

/** A card, over the board; closing it keeps a description being written (D-132). */
export function CardPanel({
  workspaceId,
  cardId,
  onGoal,
  onClose,
}: {
  workspaceId: string;
  cardId: string;
  /** It became a goal: it is no longer on the board. */
  onGoal: () => void;
  onClose: () => void;
}) {
  const { t } = useTranslation("rooms");
  const query = useCard(workspaceId, cardId);
  const card = query.data;
  const change = useChangeCard(workspaceId);
  // Its own mutation: a move meanwhile must not drop the comment's reset.
  const comment = useChangeCard(workspaceId);
  const remove = useDeleteCard(workspaceId);
  const draft = useRef<string | null>(null);
  const onDraft = useCallback((next: string | null) => {
    draft.current = next;
  }, []);
  const update = (body: UpdateCard) =>
    change.mutate({ kind: "update", cardId, body });
  const close = () => {
    if (draft.current !== null) update({ description: draft.current });
    onClose();
  };
  const error = query.error ?? change.error ?? comment.error ?? remove.error;
  return (
    <Sheet
      label={t("board.card.panel")}
      title={
        card ? (
          <Title card={card} onRename={(title) => update({ title })} />
        ) : (
          t("board.card.loading")
        )
      }
      onClose={close}
    >
      {error ? (
        <p role="alert" className="mb-2 text-sm text-danger">
          {errorText(error)}
        </p>
      ) : null}
      {card ? (
        <div className="m-tdp">
          <div className="m-tdl">
            <Content {...{ workspaceId, card, change, onGoal, onDraft }} />
            <CardEnd
              archived={card.archived}
              busy={change.isPending || remove.isPending}
              onArchive={
                card.goal === null || isFree(card.goal.status)
                  ? () => update({ archived: !card.archived })
                  : undefined
              }
              onDelete={() => remove.mutate(cardId, { onSuccess: onClose })}
            />
          </div>
          <Comments {...{ workspaceId, card, comment }} />
        </div>
      ) : null}
    </Sheet>
  );
}
