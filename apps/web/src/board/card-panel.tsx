import type {
  BoardColumn,
  CardDetail,
  GoalStatus,
  OrgGroup,
  SidebarMember,
  UpdateCard,
} from "@felis/shared";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSidebar } from "../app-views/queries.ts";
import { CardSessions } from "../code/card-sessions.tsx";
import { CardGoal } from "../goals/card-goal.tsx";
import { isComposing } from "../lib/composing.ts";
import { useOrg } from "../org/org-queries.ts";
import { errorText } from "../settings/errors.ts";
import { CloseIcon } from "../ui/close-icon.tsx";
import { Select } from "../ui/select.tsx";
import {
  useBoard,
  useCard,
  useChangeCard,
  useDeleteCard,
} from "./board-queries.ts";
import { CardActivity } from "./card-activity.tsx";
import { CardAssignees } from "./card-assignees.tsx";
import { CardDescription, type DescriptionEdit } from "./card-description.tsx";
import { CardPanelFooter } from "./card-panel-footer.tsx";

function PanelHeader({
  card,
  onRename,
  onClose,
}: {
  card: CardDetail;
  onRename: (title: string) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation("rooms");
  const [title, setTitle] = useState(card.title);
  useEffect(() => setTitle(card.title), [card.title]);
  const save = () => {
    const next = title.trim();
    if (next.length === 0 || next === card.title) {
      setTitle(card.title);
      return;
    }
    onRename(next);
    setTitle(next);
  };
  return (
    <header className="flex items-start gap-3 px-6 pb-3.5 pt-[22px]">
      <label className="min-w-0 flex-1">
        <span className="sr-only">{t("board.card.title")}</span>
        <input
          value={title}
          maxLength={200}
          aria-label={t("board.card.title")}
          onChange={(event) => setTitle(event.target.value)}
          onBlur={save}
          onKeyDown={(event) => {
            if (isComposing(event)) return;
            if (event.key !== "Enter") return;
            event.preventDefault();
            event.currentTarget.blur();
          }}
          className="input h-11 border-transparent px-2.5 text-[21px] font-semibold tracking-[-0.02em]"
        />
      </label>
      <button
        type="button"
        aria-label={t("board.card.close")}
        onClick={onClose}
        className="icon-btn flex-none"
      >
        <CloseIcon />
      </button>
    </header>
  );
}

function ColumnField({
  columnId,
  columns,
  onChange,
}: {
  columnId: string;
  columns: readonly BoardColumn[];
  onChange: (columnId: string) => void;
}) {
  const { t } = useTranslation("rooms");
  return (
    <div className="flex items-center gap-2 text-[13px]">
      <span className="eyebrow w-[76px]">{t("board.card.column")}</span>
      <Select
        label={t("board.card.column")}
        value={columnId}
        options={columns.map((column) => ({
          id: column.id,
          label: column.name,
        }))}
        onChange={onChange}
        className="h-8 flex-1 text-[13px]"
      />
    </div>
  );
}

/** Refused or stopped, a goal gives its card back to the board. */
const isFree = (status: GoalStatus) =>
  status === "refused" || status === "stopped";

function PanelContent({
  workspaceId,
  card,
  columns,
  members,
  groups,
  change,
  comment,
  remove,
  error,
  onClose,
  onGoal,
  onDescriptionEdit,
}: {
  workspaceId: string;
  card: CardDetail;
  columns: readonly BoardColumn[];
  members: readonly SidebarMember[];
  groups: readonly OrgGroup[];
  change: ReturnType<typeof useChangeCard>;
  /** Its own mutation: a move meanwhile must not drop the draft's reset. */
  comment: ReturnType<typeof useChangeCard>;
  remove: ReturnType<typeof useDeleteCard>;
  error: Error | null;
  onClose: () => void;
  onGoal: () => void;
  onDescriptionEdit: (state: DescriptionEdit | null) => void;
}) {
  const update = (body: UpdateCard) =>
    change.mutate({ kind: "update", cardId: card.id, body });
  return (
    <>
      <PanelHeader
        card={card}
        onRename={(title) => update({ title })}
        onClose={onClose}
      />
      <div className="flex min-h-0 flex-1 flex-col gap-[22px] overflow-y-auto px-6 pt-1.5">
        <ColumnField
          columnId={card.columnId}
          columns={columns}
          onChange={(columnId) =>
            update({ move: { columnId, index: Number.MAX_SAFE_INTEGER } })
          }
        />
        <CardAssignees
          assignees={card.assignees}
          members={members}
          groups={groups}
          disabled={change.isPending}
          onChange={(assignees) => update({ assignees })}
        />
        <CardDescription
          description={card.description}
          onChange={(description) => update({ description })}
          onEditingChange={onDescriptionEdit}
        />
        <CardGoal workspaceId={workspaceId} card={card} onLaunched={onGoal} />
        <CardSessions workspaceId={workspaceId} card={card} />
        <CardActivity
          activity={card.activity}
          members={members}
          groups={groups}
        />
      </div>
      {error ? (
        <p
          role="alert"
          className="border-t border-line px-6 py-2 text-[13px] text-danger"
        >
          {errorText(error)}
        </p>
      ) : null}
      <CardPanelFooter
        archived={card.archived}
        pending={change.isPending || comment.isPending || remove.isPending}
        onSend={(body, onSent) =>
          comment.mutate(
            { kind: "comment", cardId: card.id, body: { body } },
            { onSuccess: onSent },
          )
        }
        onArchive={
          card.goal === null || isFree(card.goal.status)
            ? () => update({ archived: !card.archived })
            : undefined
        }
        onDelete={() => remove.mutate(card.id, { onSuccess: onClose })}
      />
    </>
  );
}

/** Closing the panel, without losing a description being written. */
function useKeptDescription(onClose: () => void) {
  const edit = useRef<DescriptionEdit | null>(null);
  const report = useCallback((state: DescriptionEdit | null) => {
    edit.current = state;
  }, []);
  /** The veil: a changed draft stays. */
  const dismiss = () => {
    if (edit.current?.dirty !== true) onClose();
  };
  /** Escape closes an untouched editor first, then the panel. */
  const onEscape = () => {
    if (edit.current === null) onClose();
    else if (!edit.current.dirty) edit.current.cancel();
  };
  return { report, dismiss, onEscape };
}

function usePanelFocus(panel: { current: HTMLElement | null }) {
  useEffect(() => {
    const previous =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    panel.current?.focus();
    return () => {
      previous?.focus();
    };
  }, [panel]);
}

/** A card's detail, over the board, closing on the veil, × or Escape (D-132). */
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
  const card = useCard(workspaceId, cardId);
  const board = useBoard(workspaceId, card.data?.boardId);
  const members = useSidebar(workspaceId).data?.members ?? [];
  const groups = useOrg(workspaceId).data?.groups ?? [];
  const change = useChangeCard(workspaceId);
  const comment = useChangeCard(workspaceId);
  const remove = useDeleteCard(workspaceId);
  const panel = useRef<HTMLElement>(null);
  const kept = useKeptDescription(onClose);
  usePanelFocus(panel);
  const error = card.error ?? change.error ?? comment.error ?? remove.error;
  return (
    <>
      <button
        type="button"
        tabIndex={-1}
        aria-hidden="true"
        onClick={kept.dismiss}
        className="absolute inset-0 z-10 cursor-default bg-bg/70"
      />
      <aside
        ref={panel}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={t("board.card.panel")}
        onKeyDown={(event) => {
          if (event.key !== "Escape" || isComposing(event)) return;
          event.stopPropagation();
          kept.onEscape();
        }}
        className="pop absolute inset-y-0 right-0 z-20 flex w-[min(640px,100%)] flex-col rounded-l-lg rounded-r-none border-r-0 bg-panel focus-visible:outline-none"
      >
        {card.data ? (
          <PanelContent
            workspaceId={workspaceId}
            card={card.data}
            columns={board.data?.columns ?? []}
            members={members}
            groups={groups}
            change={change}
            comment={comment}
            remove={remove}
            error={error}
            onClose={onClose}
            onGoal={onGoal}
            onDescriptionEdit={kept.report}
          />
        ) : (
          <header className="flex items-center gap-2 px-6 py-4">
            <p className="t3 min-w-0 flex-1 text-[13px]">
              {card.error ? errorText(card.error) : t("board.card.loading")}
            </p>
            <button
              type="button"
              aria-label={t("board.card.close")}
              onClick={onClose}
              className="icon-btn"
            >
              <CloseIcon />
            </button>
          </header>
        )}
      </aside>
    </>
  );
}
