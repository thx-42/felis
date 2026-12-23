import type { Circle, PersonCardSummary } from "@felis/shared";
import { useNavigate, useSearch } from "@tanstack/react-router";
import type { TFunction } from "i18next";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { Button } from "../ui/button.tsx";
import { PlusIcon } from "../ui/plus-icon.tsx";
import { NewCardDialog, NewCircleDialog } from "./people-dialogs.tsx";
import { peopleErrorText } from "./people-errors.ts";
import { type PeopleLookup, usePeopleLookup } from "./people-lookup.ts";
import { Avatar, VerifyChip } from "./people-parts.tsx";
import { usePersonCards } from "./people-queries.ts";
import { PersonCard } from "./person-card.tsx";
import { peopleSearchSchema } from "./search.ts";

function PeopleHeader({
  fresh,
  onNewCircle,
  onNewCard,
}: {
  fresh: number;
  onNewCircle: () => void;
  onNewCard: () => void;
}) {
  const { t } = useTranslation("people");
  return (
    <header className="flex flex-wrap items-start gap-4">
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <h1 className="text-[28px] font-semibold tracking-[-0.01em]">
          {t("title")}
        </h1>
        <p className="t2 max-w-[620px] text-sm leading-relaxed">
          {t("intro")}
          {fresh > 0 ? ` ${t("toVerify", { count: fresh })}` : null}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={onNewCircle}>
          <PlusIcon className="size-4" />
          {t("newCircle")}
        </Button>
        <Button variant="accent" onClick={onNewCard}>
          <PlusIcon className="size-4" />
          {t("newCard")}
        </Button>
      </div>
    </header>
  );
}

function CircleFilters({
  circles,
  current,
  onPick,
}: {
  circles: readonly Circle[];
  current: string;
  onPick: (circleId: string) => void;
}) {
  const { t } = useTranslation("people");
  const items = [
    { id: "all", name: t("allCircles") },
    ...circles.map((circle) => ({ id: circle.id, name: circle.name })),
  ];
  return (
    <fieldset className="flex flex-wrap gap-1.5">
      <legend className="sr-only">{t("circlesLabel")}</legend>
      {items.map((item) => (
        <button
          key={item.id}
          type="button"
          aria-pressed={current === item.id}
          onClick={() => onPick(item.id)}
          className={cn(
            "rounded-full border border-line px-3 py-1.5 text-[13px] text-ink-2 hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent",
            current === item.id && "border-line-2 bg-hover text-ink",
          )}
        >
          {item.name}
        </button>
      ))}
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
  if (card.originDocPath) {
    return t("list.fromDocument", { doc: card.originDocPath });
  }
  const creator = lookup.nameOf(card.createdByMemberId);
  return creator
    ? t("card.addedBy", { name: creator })
    : t(`kinds.${card.kind}`);
}

function PersonRow({
  card,
  sub,
  onOpen,
}: {
  card: PersonCardSummary;
  sub: string;
  onOpen: () => void;
}) {
  const { t } = useTranslation("people");
  return (
    <button
      type="button"
      onClick={onOpen}
      className="flex min-h-16 w-full items-center gap-3.5 px-4 py-2.5 text-left hover:bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
    >
      <Avatar name={card.name} />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-sm font-medium">{card.name}</span>
        <span className="truncate text-[13px] text-ink-3">{sub}</span>
      </span>
      {card.kind !== "member" ? (
        <span className="chip">{t(`kinds.${card.kind}`)}</span>
      ) : null}
      {card.status === "provisional" ? <VerifyChip /> : null}
    </button>
  );
}

function CircleGroup({
  name,
  cards,
  lookup,
  onOpen,
}: {
  name: string;
  cards: readonly PersonCardSummary[];
  lookup: PeopleLookup;
  onOpen: (cardId: string) => void;
}) {
  const { t } = useTranslation("people");
  return (
    <section className="flex flex-col gap-2">
      <h2 className="flex items-center gap-2 px-0.5 text-[13px] font-medium text-ink-3">
        {name}
        <span className="font-normal">{cards.length}</span>
      </h2>
      <div className="divide-y divide-line overflow-hidden rounded-xl border border-line bg-surface">
        {cards.map((card) => (
          <PersonRow
            key={card.id}
            card={card}
            sub={subline(card, lookup, t)}
            onOpen={() => onOpen(card.id)}
          />
        ))}
      </div>
    </section>
  );
}

function PeopleGroups({
  cards,
  shown,
  circles,
  lookup,
  onOpen,
}: {
  cards: readonly PersonCardSummary[];
  shown: readonly PersonCardSummary[];
  circles: readonly Circle[];
  lookup: PeopleLookup;
  onOpen: (cardId: string) => void;
}) {
  const { t } = useTranslation("people");
  const groups = circles
    .map((circle) => ({
      circle,
      cards: shown.filter((card) => card.circleId === circle.id),
    }))
    .filter((group) => group.cards.length > 0);
  if (groups.length === 0) {
    return (
      <p className="t3 text-sm">
        {cards.length === 0 ? t("empty") : t("emptyCircle")}
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-5">
      {groups.map((group) => (
        <CircleGroup
          key={group.circle.id}
          name={group.circle.name}
          cards={group.cards}
          lookup={lookup}
          onOpen={onOpen}
        />
      ))}
    </div>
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
  const data = cards.data;
  const circles = data?.circles ?? [];
  const all = data?.cards ?? [];
  const current =
    circle !== undefined && circles.some((one) => one.id === circle)
      ? circle
      : "all";
  const shown =
    current === "all" ? all : all.filter((card) => card.circleId === current);
  const fresh = all.filter((card) => card.status === "provisional").length;
  const created = (id: string) => {
    setDialog(null);
    nav.openCard(id);
  };
  return (
    <div className="mx-auto flex w-full max-w-[1120px] flex-col gap-5 px-4 py-6 md:px-8 md:py-10">
      <PeopleHeader
        fresh={fresh}
        onNewCircle={() => setDialog("circle")}
        onNewCard={() => setDialog("card")}
      />
      <CircleFilters
        circles={circles}
        current={current}
        onPick={nav.pickCircle}
      />
      {cards.isError ? (
        <p role="alert" className="text-sm text-danger">
          {peopleErrorText(cards.error, t)}
        </p>
      ) : cards.isPending ? (
        <p className="t3 text-sm">{t("loading")}</p>
      ) : (
        <PeopleGroups
          cards={all}
          shown={shown}
          circles={circles}
          lookup={lookup}
          onOpen={nav.openCard}
        />
      )}
      <PeopleDialogs
        workspaceId={workspaceId}
        dialog={dialog}
        onClose={() => setDialog(null)}
        onCreated={created}
      />
    </div>
  );
}

/** The People page: the list by circle, or one card when `card` is in the address. */
export function PeoplePage({ workspaceId }: { workspaceId: string }) {
  const search = peopleSearchSchema.parse(useSearch({ strict: false }));
  if (search.card !== undefined && search.card !== "") {
    return (
      <PersonCard
        key={search.card}
        workspaceId={workspaceId}
        cardId={search.card}
        circle={search.circle}
      />
    );
  }
  return <PeopleList workspaceId={workspaceId} circle={search.circle} />;
}
