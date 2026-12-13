import type { AgentChangeView } from "@felis/shared";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { MemberAvatar } from "../avatar/member-avatar.tsx";
import { cn } from "../lib/cn.ts";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";
import { type Dragged, dragProps, useDropTarget } from "./org-drag.ts";
import type { MemberCardData, OrgCard } from "./org-tree.ts";
import { useAnswerChange } from "./queries.ts";

type Member = MemberCardData;

function CardBody({
  card,
  caption,
}: {
  card: Member;
  caption: string | undefined;
}) {
  const { t } = useTranslation("rooms");
  const { member, hierarchy } = card;
  const kind =
    member.kind === "human"
      ? t("org.human")
      : hierarchy?.manageReports
        ? t("org.chief")
        : t("org.agent");
  return (
    <>
      <MemberAvatar member={member} size={36} />
      <span className="min-w-0 text-left">
        <strong className="block truncate text-sm font-semibold">
          {member.displayName}
        </strong>
        <small className="t3 block truncate text-xs">
          {caption ?? kind}
          {hierarchy?.directLine
            ? ` · ${t("org.urgent", { handle: hierarchy.directLine })}`
            : ""}
        </small>
      </span>
    </>
  );
}

type CardProps = {
  card: Member;
  selected: boolean;
  onSelect: () => void;
  /** Something was dropped onto this card; none inside a group's frame. */
  onDrop?: ((dragged: Dragged) => void) | undefined;
  /** In a group: what the card says under the name, and the chief's crown. */
  caption?: string | undefined;
  chief?: boolean | undefined;
  onMakeChief?: (() => void) | undefined;
  /** The only agent under its human: the one who writes to them. */
  sole?: boolean | undefined;
};

/** A member of the chart: agents are dragged, a card outside a group takes drops. */
export function MemberCard(props: CardProps) {
  const { t } = useTranslation("rooms");
  const { card, onDrop } = props;
  const { over, targetProps } = useDropTarget(
    onDrop ? ["agent", "group"] : [],
    (dragged) => onDrop?.(dragged),
  );
  const className = cn(
    "card relative flex h-[60px] w-52 items-center gap-2.5 px-3",
    props.chief && "border-[var(--group)]",
    props.selected && "bg-hover",
    over && "border-dashed border-line-2 bg-hover",
  );
  const sole = props.sole ? (
    <span className="chip accent absolute top-1/2 left-[calc(100%+0.5rem)] -translate-y-1/2 whitespace-nowrap">
      {t("org.sole")}
    </span>
  ) : null;
  if (card.member.kind === "human") {
    return (
      <div className={className} {...targetProps}>
        <CardBody card={card} caption={undefined} />
      </div>
    );
  }
  return (
    <div className="group/card relative">
      <button
        type="button"
        className={cn(className, "cursor-grab")}
        onClick={(event) => {
          event.stopPropagation();
          props.onSelect();
        }}
        aria-pressed={props.selected}
        {...dragProps({ kind: "agent", id: card.member.id })}
        {...targetProps}
      >
        {props.chief ? (
          <span
            aria-hidden
            className="absolute -top-2.5 left-3.5 flex rounded-xs bg-bg px-0.5 text-warn"
          >
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              aria-hidden="true"
            >
              <path d="M4 17l-1-9 5 4 4-7 4 7 5-4-1 9zM5 20h14" />
            </svg>
          </span>
        ) : null}
        <CardBody card={card} caption={props.caption} />
      </button>
      {props.onMakeChief ? (
        <button
          type="button"
          className="btn btn-sm absolute -top-3 right-1 hidden group-hover/card:inline-flex focus:inline-flex"
          onClick={(event) => {
            event.stopPropagation();
            props.onMakeChief?.();
          }}
        >
          {t("org.group.makeChief")}
        </button>
      ) : null}
      {sole}
    </div>
  );
}

/** What the agent says now, and what it would say once the change is accepted. */
function ChangeDetail({ change }: { change: AgentChangeView }) {
  const { t } = useTranslation("rooms");
  if (change.before === null || change.after === null) return null;
  const rows = [
    ["org.changeFrom", change.before],
    ["org.changeTo", change.after],
  ] as const;
  return (
    <div className="flex max-h-48 flex-col gap-1.5 overflow-y-auto text-xs">
      {rows.map(([label, text]) => (
        <p key={label} className="whitespace-pre-wrap">
          <span className="eyebrow block">{t(label)}</span>
          <strong>{text.name}</strong>
          {text.description ? ` · ${text.description}` : ""}
          {"\n"}
          {text.body}
        </p>
      ))}
    </div>
  );
}

export function ProposedCard({
  workspaceId,
  card,
}: {
  workspaceId: string;
  card: Extract<OrgCard, { kind: "proposed" }>;
}) {
  const { t } = useTranslation("rooms");
  const answer = useAnswerChange(workspaceId);
  const [busy, setBusy] = useState(false);
  const reply = (value: "accept" | "decline") => {
    setBusy(true);
    answer.mutate(
      { id: card.change.id, answer: value },
      { onSettled: () => setBusy(false) },
    );
  };
  return (
    <div className="card flex w-56 flex-col gap-2 border-dashed p-3">
      <span className="text-sm">
        <strong>{card.change.name}</strong> <code>@{card.change.handle}</code>
        <small className="t3 block">
          {t("org.proposedBy", { name: card.chief })}
        </small>
      </span>
      {card.change.personal ? (
        <p className="t3 text-xs">{t("org.personalNote")}</p>
      ) : null}
      <ChangeDetail change={card.change} />
      <span className="flex gap-2">
        <Button
          variant="accent"
          size="sm"
          disabled={busy}
          onClick={() => reply("accept")}
        >
          {t("org.accept")}
        </Button>
        <Button
          variant="secondary"
          size="sm"
          disabled={busy}
          onClick={() => reply("decline")}
        >
          {t("org.decline")}
        </Button>
      </span>
      {answer.error ? (
        <p role="alert" className="text-xs text-danger">
          {errorText(answer.error)}
        </p>
      ) : null}
    </div>
  );
}
