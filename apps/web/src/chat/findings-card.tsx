import type { FindingsCard } from "@felis/shared";
import { useQueryClient } from "@tanstack/react-query";
import { Link as RouterLink } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { initials } from "../library/knowledge-layout.ts";
import { useUndoable, YesNo } from "../people/undoable.tsx";
import { verify } from "../people/verify.ts";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";

type Item = FindingsCard["items"][number];
type Status = Item["status"];

function Row({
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
    <li
      className={`row items-center gap-3 px-3 py-2.5 ${done ? "opacity-60" : ""}`}
    >
      <span
        aria-hidden="true"
        className="grid size-[30px] flex-none place-items-center rounded-full border border-accent/40 bg-accent-soft text-[11px] font-semibold"
      >
        {initials(item.name)}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="text-sm wrap-anywhere">
          <b className="font-semibold">{item.name}</b> · {item.key} :{" "}
          {item.value}
        </span>
        <span className="t3 text-xs">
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
          {item.confidence !== null ? ` · ${item.confidence} %` : null}
        </span>
      </span>
      {done ? (
        <span
          className={`flex-none text-xs ${status === "confirmed" ? "text-ok" : "t3"}`}
        >
          {t(status === "confirmed" ? "check.true" : "check.falseRemoved")}
        </span>
      ) : (
        <YesNo
          name={`${item.name} · ${item.key}`}
          waiting={waiting}
          onChoose={onChoose}
          onUndo={onUndo}
        />
      )}
    </li>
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
    <section
      className="card mt-3 px-1.5 pb-2.5 pt-1.5"
      aria-label={t("check.title")}
    >
      <p className="m-0 px-3 pb-1.5 pt-2.5 text-xs font-medium text-ink-3">
        {t("check.left", { left: open.length, total: card.items.length })}
      </p>
      <ul className="m-0 flex list-none flex-col p-0">
        {card.items.map((item) => (
          <Row
            key={item.id}
            workspaceId={workspaceId}
            item={item}
            status={status(item)}
            waiting={waiting[item.id]}
            onChoose={(yes) => choose(item.id, yes)}
            onUndo={() => undo(item.id)}
          />
        ))}
      </ul>
      {error ? (
        <p role="alert" className="px-3 text-xs text-danger">
          {errorText(error)}
        </p>
      ) : null}
      {open.length > 1 ? (
        <div className="flex gap-2 px-3 pt-2">
          <Button
            size="sm"
            onClick={() => {
              for (const item of open) choose(item.id, true);
            }}
          >
            {t("check.allTrue")}
          </Button>
        </div>
      ) : null}
    </section>
  );
}
