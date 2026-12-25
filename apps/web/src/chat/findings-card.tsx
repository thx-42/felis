import type { FindingsCard } from "@felis/shared";
import { useQueryClient } from "@tanstack/react-query";
import { Link as RouterLink } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Box, Pill } from "../kit/bits.tsx";
import { Row } from "../kit/row.tsx";
import { initials } from "../library/knowledge-layout.ts";
import { useUndoable, YesNo } from "../people/undoable.tsx";
import { verify } from "../people/verify.ts";
import { Button } from "../ui/button.tsx";
import { CardError, CardPan } from "./card-pan.tsx";

type Item = FindingsCard["items"][number];
type Status = Item["status"];

function Finding({
  workspaceId,
  item,
  status,
  waiting,
  onChoose,
  onUndo,
}: {
  workspaceId: string;
  item: Item;
  status: Status;
  waiting: boolean | undefined;
  onChoose: (yes: boolean) => void;
  onUndo: () => void;
}) {
  const { t } = useTranslation("people");
  const done = status !== "pending";
  return (
    <Row
      className={done ? "opacity-60" : undefined}
      lead={
        <span aria-hidden="true" className="m-ic text-xs font-semibold">
          {initials(item.name)}
        </span>
      }
      title={
        <span className="wrap-anywhere">
          <strong>{item.name}</strong> · {item.key} : {item.value}
        </span>
      }
      text={
        <>
          {item.path && item.documentTitle ? (
            <RouterLink
              className="underline"
              params={{ workspaceId }}
              to="/w/$workspaceId/library"
              search={{ tab: "files", file: item.path }}
            >
              {item.documentTitle}
            </RouterLink>
          ) : null}
          {item.path && item.documentTitle && item.confidence !== null
            ? " · "
            : null}
          {item.confidence !== null ? `${item.confidence} %` : null}
        </>
      }
      aside={
        done ? (
          <Pill tone={status === "confirmed" ? "good" : "plain"}>
            {t(status === "confirmed" ? "check.true" : "check.falseRemoved")}
          </Pill>
        ) : (
          <YesNo
            name={`${item.name} · ${item.key}`}
            waiting={waiting}
            onChoose={onChoose}
            onUndo={onUndo}
          />
        )
      }
    />
  );
}

/** What the agent is not sure of, to check line by line or all at once. */
export function FindingsCardView({
  card,
  workspaceId,
  onApplied,
}: {
  card: FindingsCard;
  workspaceId: string;
  onApplied: () => void;
}) {
  const { t } = useTranslation("people");
  const client = useQueryClient();
  const [sent, setSent] = useState<Record<string, Status>>({});
  const byId = new Map(card.items.map((item) => [item.id, item]));
  const { waiting, choose, undo, error } = useUndoable(async (id, yes) => {
    const item = byId.get(id);
    if (!item) return;
    await verify(workspaceId, item, yes);
    setSent((now) => ({ ...now, [id]: yes ? "confirmed" : "rejected" }));
    await client.invalidateQueries({ queryKey: ["people-cards", workspaceId] });
    onApplied();
  });
  const status = (item: Item) => sent[item.id] ?? item.status;
  const open = card.items.filter(
    (item) => status(item) === "pending" && waiting[item.id] === undefined,
  );
  return (
    <CardPan
      icon="ppl"
      label={t("check.title")}
      title={t("check.left", { left: open.length, total: card.items.length })}
    >
      <Box>
        {card.items.map((item) => (
          <Finding
            key={item.id}
            workspaceId={workspaceId}
            item={item}
            status={status(item)}
            waiting={waiting[item.id]}
            onChoose={(yes) => choose(item.id, yes)}
            onUndo={() => undo(item.id)}
          />
        ))}
      </Box>
      <CardError error={error} />
      {open.length > 1 ? (
        <Button
          size="sm"
          className="justify-self-start"
          onClick={() => {
            for (const item of open) choose(item.id, true);
          }}
        >
          {t("check.allTrue")}
        </Button>
      ) : null}
    </CardPan>
  );
}
