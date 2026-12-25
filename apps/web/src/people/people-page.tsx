import type { Circle, PersonCardSummary } from "@felis/shared";
import { useNavigate, useSearch } from "@tanstack/react-router";
import type { TFunction } from "i18next";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { IconTile } from "../kit/bits.tsx";
import { Icon } from "../kit/icon.tsx";
import { RowButton } from "../kit/row.tsx";
import { cn } from "../lib/cn.ts";
import { ToolPage } from "../shell/tool-page.tsx";
import { NewCardDialog, NewCircleDialog } from "./people-dialogs.tsx";
import { peopleErrorText } from "./people-errors.ts";
import { type PeopleLookup, usePeopleLookup } from "./people-lookup.ts";
import { VerifyChip } from "./people-parts.tsx";
import { usePersonCards } from "./people-queries.ts";
import { PersonCard } from "./person-card.tsx";
import { PersonQuestions } from "./person-questions.tsx";
import { peopleSearchSchema } from "./search.ts";

function CircleFilters({
  circles,
  current,
  onPick,
  onNewCircle,
}: {
  circles: readonly Circle[];
  current: string;
  onPick: (circleId: string) => void;
  onNewCircle: () => void;
}) {
  const { t } = useTranslation("people");
  const items = [
    { id: "all", name: t("allCircles") },
    ...circles.map((circle) => ({ id: circle.id, name: circle.name })),
  ];
  return (
    <fieldset
      aria-label={t("circlesLabel")}
      className="m-chips m-0 min-w-0 border-0 px-0 pt-0! pb-[8px]!"
    >
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          aria-pressed={current === item.id}
          onClick={() => onPick(item.id)}
          className={cn(current === item.id && "m-on")}
        >
          {item.name}
        </button>
      ))}
      <button type="button" onClick={onNewCircle}>
        <Icon name="plus" />
        {t("newCircle")}
      </button>
    </fieldset>
  );
}

function subline(
  card: PersonCardSummary,
  lookup: PeopleLookup,
  t: TFunction<"people">,
): string {
  if (card.kind === "member") {
    const member = lookup.members.find((entry) => entry.id === card.memberId);
    if (member?.title?.trim()) return member.title;
    return t(`kinds.${member?.kind === "agent" ? "agent" : "member"}`);
  }
  const kind = t(`kinds.${card.kind}`);
  if (card.originDocPath) {
    return `${kind}, ${t("list.fromDocument", { doc: card.originDocPath })}`;
  }
  const creator = lookup.nameOf(card.createdByMemberId);
  return creator ? `${kind}, ${t("card.addedBy", { name: creator })}` : kind;
}

function PersonRow({
  card,
  sub,
  circleName,
  onOpen,
}: {
  card: PersonCardSummary;
  sub: string;
  circleName: string;
  onOpen: () => void;
}) {
  return (
    <RowButton
      chevron={false}
      strong
      lead={<IconTile name={card.kind === "company" ? "biz" : "ppl"} />}
      title={card.name}
      text={sub}
      aside={
        <span className="m-flx m-pacts">
          {card.status === "provisional" ? <VerifyChip /> : null}
          <span className="m-pc2">{circleName}</span>
        </span>
      }
      onClick={onOpen}
    />
  );
}

function usePeopleNav(workspaceId: string, circle: string | undefined) {
  const navigate = useNavigate();
  const openCard = (id: string) => {
    void navigate({
      to: "/w/$workspaceId/people",
      params: { workspaceId },
      search: { card: id, ...(circle ? { circle } : {}) },
    });
  };
  const pickCircle = (id: string) => {
    void navigate({
      to: "/w/$workspaceId/people",
      params: { workspaceId },
      search: id === "all" ? {} : { circle: id },
    });
  };
  return { openCard, pickCircle };
}

function PeopleDialogs({
  workspaceId,
  dialog,
  onClose,
  onCreated,
}: {
  workspaceId: string;
  dialog: "circle" | "card" | null;
  onClose: () => void;
  onCreated: (cardId: string) => void;
}) {
  if (dialog === "circle") {
    return <NewCircleDialog workspaceId={workspaceId} onClose={onClose} />;
  }
  if (dialog === "card") {
    return (
      <NewCardDialog
        workspaceId={workspaceId}
        onClose={onClose}
        onCreated={onCreated}
      />
    );
  }
  return null;
}

function useCircleOrder(circles: readonly Circle[]) {
  const rank = new Map(circles.map((circle, index) => [circle.id, index]));
  return (a: PersonCardSummary, b: PersonCardSummary) =>
    (rank.get(a.circleId) ?? circles.length) -
    (rank.get(b.circleId) ?? circles.length);
}

function CardsList({
  cards,
  shown,
  lookup,
  circleName,
  onOpen,
}: {
  cards: ReturnType<typeof usePersonCards>;
  shown: readonly PersonCardSummary[];
  lookup: PeopleLookup;
  circleName: (id: string) => string;
  onOpen: (id: string) => void;
}) {
  const { t } = useTranslation("people");
  if (cards.isError) {
    return (
      <p role="alert" className="m-err">
        {peopleErrorText(cards.error, t)}
      </p>
    );
  }
  if (cards.isPending) return <p className="m-emp">{t("loading")}</p>;
  if (shown.length === 0) {
    return (
      <p className="m-emp">
        {(cards.data?.cards.length ?? 0) === 0 ? t("empty") : t("emptyCircle")}
      </p>
    );
  }
  return (
    <div className="m-lst">
      {shown.map((card) => (
        <PersonRow
          key={card.id}
          card={card}
          sub={subline(card, lookup, t)}
          circleName={circleName(card.circleId)}
          onOpen={() => onOpen(card.id)}
        />
      ))}
    </div>
  );
}

function PeopleList({
  workspaceId,
  circle,
}: {
  workspaceId: string;
  circle?: string | undefined;
}) {
  const { t } = useTranslation("people");
  const cards = usePersonCards(workspaceId);
  const lookup = usePeopleLookup(workspaceId);
  const [dialog, setDialog] = useState<"circle" | "card" | null>(null);
  const nav = usePeopleNav(workspaceId, circle);
  const byCircle = useCircleOrder(cards.data?.circles ?? []);
  const data = cards.data;
  const circles = data?.circles ?? [];
  const all = data?.cards ?? [];
  const current =
    circle !== undefined && circles.some((one) => one.id === circle)
      ? circle
      : "all";
  const shown = (
    current === "all" ? all : all.filter((card) => card.circleId === current)
  ).toSorted(byCircle);
  const fresh = all.filter((card) => card.status === "provisional").length;
  const circleName = (id: string) =>
    circles.find((one) => one.id === id)?.name ?? id;
  const created = (id: string) => {
    setDialog(null);
    nav.openCard(id);
  };
  return (
    <ToolPage
      workspaceId={workspaceId}
      title={t("title")}
      text={
        <>
          {t("intro")}
          {fresh > 0 ? `, ${t("toVerify", { count: fresh })}` : null}
        </>
      }
      action={
        <button
          type="button"
          className="m-bt"
          onClick={() => setDialog("card")}
        >
          {t("newCard")}
        </button>
      }
    >
      <CircleFilters
        circles={circles}
        current={current}
        onPick={nav.pickCircle}
        onNewCircle={() => setDialog("circle")}
      />
      <PersonQuestions workspaceId={workspaceId} />
      <CardsList
        cards={cards}
        shown={shown}
        lookup={lookup}
        circleName={circleName}
        onOpen={nav.openCard}
      />
      <PeopleDialogs
        workspaceId={workspaceId}
        dialog={dialog}
        onClose={() => setDialog(null)}
        onCreated={created}
      />
    </ToolPage>
  );
}

/** The People page: the list by circle, and the open card over it. */
export function PeoplePage({ workspaceId }: { workspaceId: string }) {
  const search = peopleSearchSchema.parse(useSearch({ strict: false }));
  return (
    <>
      <PeopleList workspaceId={workspaceId} circle={search.circle} />
      {search.card !== undefined && search.card !== "" ? (
        <PersonCard
          key={search.card}
          workspaceId={workspaceId}
          cardId={search.card}
          circle={search.circle}
        />
      ) : null}
    </>
  );
}
