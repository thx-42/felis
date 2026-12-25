import {
  type Circle,
  hasRight,
  type PersonCardDetail,
  type PersonCardSummary,
} from "@felis/shared";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Sheet } from "../kit/sheet.tsx";
import { usePeople } from "../manage/queries.ts";
import { CardActions } from "./card-actions.tsx";
import { DeleteDialog, MergeDialog, RenameDialog } from "./card-dialogs.tsx";
import { CardDocuments } from "./card-documents.tsx";
import { CardHeader } from "./card-header.tsx";
import { CardInfos } from "./card-infos.tsx";
import { CardLinks } from "./card-links.tsx";
import { CardNotes } from "./card-notes.tsx";
import { CardNoticed } from "./card-noticed.tsx";
import { CardOpenQuestions } from "./card-questions.tsx";
import { peopleErrorText } from "./people-errors.ts";
import { usePeopleLookup } from "./people-lookup.ts";
import {
  usePersonCard,
  usePersonCards,
  useUpdateCard,
} from "./people-queries.ts";

type Dialog = "merge" | "rename" | "delete";

function CardDialogs({
  workspaceId,
  card,
  circles,
  cards,
  dialog,
  circle,
  onClose,
}: {
  workspaceId: string;
  card: PersonCardDetail;
  circles: readonly Circle[];
  cards: readonly PersonCardSummary[];
  dialog: Dialog | null;
  circle: string | undefined;
  onClose: () => void;
}) {
  const navigate = useNavigate();
  const goPeople = (cardId: string | undefined) => {
    onClose();
    void navigate({
      to: "/w/$workspaceId/people",
      params: { workspaceId },
      search: {
        ...(cardId ? { card: cardId } : {}),
        ...(circle ? { circle } : {}),
      },
    });
  };
  if (dialog === "merge") {
    return (
      <MergeDialog
        workspaceId={workspaceId}
        card={card}
        cards={cards}
        circles={circles}
        onClose={onClose}
        onMerged={(id) => goPeople(id)}
      />
    );
  }
  if (dialog === "rename") {
    return (
      <RenameDialog workspaceId={workspaceId} card={card} onClose={onClose} />
    );
  }
  if (dialog === "delete") {
    return (
      <DeleteDialog
        workspaceId={workspaceId}
        card={card}
        onClose={onClose}
        onDeleted={() => goPeople(undefined)}
      />
    );
  }
  return null;
}

function useCanManage(workspaceId: string): boolean {
  const people = usePeople(workspaceId);
  return (
    people !== undefined && hasRight(people.book, people.self, "workspace")
  );
}

/** One card, opened as a sheet over the contacts list. */
export function PersonCard({
  workspaceId,
  cardId,
  circle,
}: {
  workspaceId: string;
  cardId: string;
  circle?: string | undefined;
}) {
  const { t } = useTranslation("people");
  const navigate = useNavigate();
  const detail = usePersonCard(workspaceId, cardId);
  const list = usePersonCards(workspaceId);
  const lookup = usePeopleLookup(workspaceId);
  const canManage = useCanManage(workspaceId);
  const update = useUpdateCard(workspaceId, cardId);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const card = detail.data;
  const close = () => {
    void navigate({
      to: "/w/$workspaceId/people",
      params: { workspaceId },
      search: circle ? { circle } : {},
    });
  };
  const updateCircle = (circleId: string) => update.mutate({ circleId });
  return (
    <>
      <Sheet label={card?.name ?? t("title")} onClose={close}>
        {card === undefined ? (
          <p
            role={detail.isError ? "alert" : undefined}
            className={detail.isError ? "m-err" : "m-emp"}
          >
            {detail.isError ? peopleErrorText(detail.error, t) : t("loading")}
          </p>
        ) : (
          <>
            <CardHeader
              card={card}
              circles={list.data?.circles ?? []}
              lookup={lookup}
              canManage={canManage}
              onCircle={updateCircle}
            />
            <CardOpenQuestions card={card} />
            <CardNoticed card={card} />
            <CardInfos workspaceId={workspaceId} card={card} lookup={lookup} />
            {update.isError ? (
              <p role="alert" className="m-err">
                {peopleErrorText(update.error, t)}
              </p>
            ) : null}
            {card.documents.length > 0 ? (
              <>
                <CardDocuments workspaceId={workspaceId} card={card} />
                <CardLinks workspaceId={workspaceId} card={card} />
              </>
            ) : null}
            <CardNotes workspaceId={workspaceId} card={card} lookup={lookup} />
            <CardActions
              workspaceId={workspaceId}
              card={card}
              canManage={canManage}
              busy={update.isPending}
              onConfirm={() => update.mutate({ status: "confirmed" })}
              onMerge={() => setDialog("merge")}
              onEdit={() => setDialog("rename")}
              onDelete={() => setDialog("delete")}
            />
          </>
        )}
      </Sheet>
      {card === undefined ? null : (
        <CardDialogs
          workspaceId={workspaceId}
          card={card}
          circles={list.data?.circles ?? []}
          cards={list.data?.cards ?? []}
          dialog={dialog}
          circle={circle}
          onClose={() => setDialog(null)}
        />
      )}
    </>
  );
}
