import {
  type Circle,
  hasRight,
  type PersonCardDetail,
  type PersonCardSummary,
} from "@felis/shared";
import { Link, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { usePeople } from "../manage/queries.ts";
import { LineIcon } from "../ui/line-icon.tsx";
import { ConnectCardButton } from "./card-connect.tsx";
import { DeleteDialog, MergeDialog, RenameDialog } from "./card-dialogs.tsx";
import { CardDocuments } from "./card-documents.tsx";
import { CardHeader } from "./card-header.tsx";
import { CardInfos } from "./card-infos.tsx";
import { CardLinks } from "./card-links.tsx";
import { CardNames } from "./card-names.tsx";
import { CardNotes } from "./card-notes.tsx";
import { CardSources } from "./card-sources.tsx";
import { peopleErrorText } from "./people-errors.ts";
import { usePeopleLookup } from "./people-lookup.ts";
import {
  usePersonCard,
  usePersonCards,
  useUpdateCard,
} from "./people-queries.ts";

type CardTab = "info" | "sources" | "documents" | "notes" | "names" | "links";
type Dialog = "merge" | "rename" | "delete";

const backPath = "M15 6l-6 6 6 6";

function CardTabs({
  tab,
  notes,
  documents,
  sources,
  onTab,
}: {
  tab: CardTab;
  notes: number;
  documents: number;
  sources: number;
  onTab: (tab: CardTab) => void;
}) {
  const { t } = useTranslation("people");
  const entries: readonly { id: CardTab; label: string }[] = [
    { id: "info", label: t("card.tabs.info") },
    ...(sources > 0
      ? [
          {
            id: "sources" as const,
            label: t("card.tabs.sources", { count: sources }),
          },
        ]
      : []),
    ...(documents > 0
      ? [
          {
            id: "documents" as const,
            label: t("card.tabs.documents", { count: documents }),
          },
        ]
      : []),
    { id: "notes", label: t("card.tabs.notes", { count: notes }) },
    { id: "names", label: t("card.tabs.names") },
    ...(documents > 0
      ? [{ id: "links" as const, label: t("card.tabs.links") }]
      : []),
  ];
  return (
    <div
      role="tablist"
      aria-label={t("card.tabsLabel")}
      className="flex gap-5 border-b border-line"
    >
      {entries.map((entry) => (
        <button
          key={entry.id}
          type="button"
          role="tab"
          aria-selected={tab === entry.id}
          onClick={() => onTab(entry.id)}
          className={cn(
            "-mb-px border-b-2 border-transparent pb-2.5 text-sm text-ink-3 max-md:min-h-11",
            tab === entry.id && "border-ink text-ink",
          )}
        >
          {entry.label}
        </button>
      ))}
    </div>
  );
}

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

function CardTabBody({
  tab,
  workspaceId,
  card,
  lookup,
}: {
  tab: CardTab;
  workspaceId: string;
  card: PersonCardDetail;
  lookup: ReturnType<typeof usePeopleLookup>;
}) {
  if (tab === "sources") {
    return <CardSources workspaceId={workspaceId} card={card} />;
  }
  if (tab === "documents") {
    return <CardDocuments workspaceId={workspaceId} card={card} />;
  }
  if (tab === "links") {
    return <CardLinks workspaceId={workspaceId} card={card} />;
  }
  if (tab === "notes") {
    return <CardNotes workspaceId={workspaceId} card={card} lookup={lookup} />;
  }
  if (tab === "names") {
    return <CardNames workspaceId={workspaceId} card={card} lookup={lookup} />;
  }
  return <CardInfos workspaceId={workspaceId} card={card} lookup={lookup} />;
}

/** Falls back to Infos when the chosen tab has nothing to show. */
function shownTab(tab: CardTab, card: PersonCardDetail | undefined): CardTab {
  const documents = (card?.documents.length ?? 0) > 0;
  if (!documents && (tab === "documents" || tab === "links")) return "info";
  if (tab === "sources" && !card?.facts.length) return "info";
  return tab;
}

function useCanManage(workspaceId: string): boolean {
  const people = usePeople(workspaceId);
  return (
    people !== undefined && hasRight(people.book, people.self, "workspace")
  );
}

/** One card: its head, actions, and the Infos, Documents, Notes, names and Liens tabs. */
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
  const detail = usePersonCard(workspaceId, cardId);
  const list = usePersonCards(workspaceId);
  const lookup = usePeopleLookup(workspaceId);
  const canManage = useCanManage(workspaceId);
  const update = useUpdateCard(workspaceId, cardId);
  const [tab, setTab] = useState<CardTab>("info");
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const backSearch = circle ? { circle } : {};
  const card = detail.data;
  const activeTab = shownTab(tab, card);
  return (
    <div className="mx-auto flex w-full max-w-[1120px] flex-col gap-5 px-4 py-6 md:px-8 md:py-10">
      <Link
        to="/w/$workspaceId/people"
        params={{ workspaceId }}
        search={backSearch}
        className="btn btn-ghost gap-1.5 self-start no-underline"
      >
        <LineIcon d={backPath} className="size-4" />
        {t("card.back")}
      </Link>
      {card === undefined ? (
        <p
          role={detail.isError ? "alert" : undefined}
          className={detail.isError ? "text-sm text-danger" : "t3 text-sm"}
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
            busy={update.isPending}
            onCircle={(circleId) => update.mutate({ circleId })}
            onConfirm={() => update.mutate({ status: "confirmed" })}
            onMerge={() => setDialog("merge")}
            onEdit={() => setDialog("rename")}
            onDelete={() => setDialog("delete")}
            connect={
              <ConnectCardButton workspaceId={workspaceId} card={card} />
            }
          />
          {update.isError ? (
            <p role="alert" className="text-sm text-danger">
              {peopleErrorText(update.error, t)}
            </p>
          ) : null}
          <CardTabs
            tab={activeTab}
            notes={card.notes.length}
            documents={card.documents.length}
            sources={card.facts.length}
            onTab={setTab}
          />
          <CardTabBody
            tab={activeTab}
            workspaceId={workspaceId}
            card={card}
            lookup={lookup}
          />
          <CardDialogs
            workspaceId={workspaceId}
            card={card}
            circles={list.data?.circles ?? []}
            cards={list.data?.cards ?? []}
            dialog={dialog}
            circle={circle}
            onClose={() => setDialog(null)}
          />
        </>
      )}
    </div>
  );
}
