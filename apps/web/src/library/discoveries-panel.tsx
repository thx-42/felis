import type { Discovery } from "@felis/shared";
import { useQueryClient } from "@tanstack/react-query";
import { Link as RouterLink } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { useUndoable, YesNo } from "../people/undoable.tsx";
import { verify } from "../people/verify.ts";
import { errorText } from "../settings/errors.ts";

import { documentDate } from "./file-format.ts";
import { useDiscoveries, useRefreshKnowledge } from "./knowledge-queries.ts";

type Of<K> = Extract<Discovery, { kind: K }>;

function FileLink({
  workspaceId,
  path,
  title,
}: {
  workspaceId: string;
  path: string;
  title: string;
}) {
  return (
    <RouterLink
      className="t3 text-xs no-underline hover:text-ink"
      params={{ workspaceId }}
      to="/w/$workspaceId/library"
      search={{ tab: "files", file: path }}
    >
      {title}
    </RouterLink>
  );
}

function Question({
  workspaceId,
  item,
}: {
  workspaceId: string;
  item: Of<"question">;
}) {
  const { t } = useTranslation("rooms");
  const client = useQueryClient();
  const refresh = useRefreshKnowledge(workspaceId);
  const id = item.questionId;
  const { waiting, choose, undo, error } = useUndoable(async (_, yes) => {
    await verify(
      workspaceId,
      {
        kind: item.review === "fact" ? "fact" : "question",
        id,
        cardId: item.cardId,
      },
      yes,
    );
    await Promise.all([
      refresh(),
      client.invalidateQueries({ queryKey: ["people-cards", workspaceId] }),
    ]);
  });
  const match = item.review === "match";
  const title = match
    ? item.evidence
    : t("library.links.question", {
        party: item.party,
        relation: item.relation,
        name: item.name,
      });
  return (
    <article className="flex flex-col gap-2 rounded-xl border border-accent/30 bg-accent-soft p-3 wrap-anywhere">
      <p className="m-0 text-sm font-medium leading-normal">{title}</p>
      {!match && item.evidence ? (
        <p className="m-0 text-xs text-ink-2">{item.evidence}</p>
      ) : null}
      <p className="m-0 text-xs text-accent">
        {match
          ? t("library.links.similarity", { score: item.confidence })
          : t("library.links.modelEstimate", { score: item.confidence })}{" "}
        {item.threshold
          ? t("library.links.currentThreshold", { threshold: item.threshold })
          : null}
      </p>
      <div className="flex items-center justify-between gap-2">
        <FileLink
          workspaceId={workspaceId}
          path={item.path}
          title={item.documentTitle}
        />
        <YesNo
          name={title}
          waiting={waiting[id]}
          onChoose={(yes) => choose(id, yes)}
          onUndo={() => undo(id)}
        />
      </div>
      {error ? (
        <p role="alert" className="text-xs text-danger">
          {errorText(error)}
        </p>
      ) : null}
    </article>
  );
}

function Deadline({
  workspaceId,
  item,
}: {
  workspaceId: string;
  item: Of<"deadline">;
}) {
  const { t, i18n } = useTranslation("rooms");
  return (
    <div className="flex flex-col gap-1 rounded-lg border border-line bg-raised p-3">
      <span className="flex items-center gap-2 text-sm">
        <span className="dot warn" />
        {t("library.links.deadline", {
          title: item.title,
          date: documentDate(item.due, i18n.language),
        })}
      </span>
      {item.question ? (
        <span className="t2 text-xs">{item.question}</span>
      ) : null}
      <span className="t3 text-xs">
        {item.cardId ? t("library.links.taskAdded") : null}
      </span>
      <FileLink
        workspaceId={workspaceId}
        path={item.path}
        title={item.documentTitle}
      />
    </div>
  );
}

function Conflict({
  workspaceId,
  item,
}: {
  workspaceId: string;
  item: Of<"conflict">;
}) {
  const { t } = useTranslation("rooms");
  return (
    <div className="flex flex-col gap-1.5 rounded-lg border border-line bg-raised p-3">
      <span className="text-sm">
        {t(`library.links.conflict.${item.field}`, { name: item.name })}
      </span>
      {item.values.map((value) => (
        <span key={value.value} className="t3 text-xs wrap-anywhere">
          {value.label} · {value.source.split("/").at(-1)}
        </span>
      ))}
      <RouterLink
        className="text-xs text-accent no-underline"
        params={{ workspaceId }}
        to="/w/$workspaceId/people"
        search={{ card: item.cardId }}
      >
        {t("library.links.openCard")}
      </RouterLink>
    </div>
  );
}

/** "Merlin noticed": links to confirm, near deadlines, details that disagree. */
export function DiscoveriesPanel({
  workspaceId,
  className,
}: {
  workspaceId: string;
  className?: string | undefined;
}) {
  const { t } = useTranslation("rooms");
  const query = useDiscoveries(workspaceId);
  const [open, setOpen] = useState(true);
  const items = query.data ?? [];
  const [offset, setOffset] = useState(0);
  const start = Math.min(
    offset,
    Math.max(0, Math.floor((items.length - 1) / 2) * 2),
  );
  if (!items.length) return null;
  return (
    <section
      aria-label={t("library.links.noticed")}
      className={cn(
        "pop absolute z-10 flex flex-col gap-3 p-3.5 max-md:inset-x-2 max-md:bottom-2 max-md:max-h-[45vh] md:right-4 md:top-4 md:max-h-[calc(100%-96px)] md:w-[330px]",
        className,
      )}
    >
      <button
        type="button"
        aria-expanded={open}
        className="flex items-center gap-2.5 text-left"
        onClick={() => setOpen(!open)}
      >
        <span className="eyebrow flex-1">{t("library.links.noticed")}</span>
        <span className="chip accent num">{items.length}</span>
      </button>
      <div
        className={cn(
          "flex flex-col gap-2.5 overflow-y-auto",
          !open && "hidden",
        )}
      >
        {items
          .slice(start, start + 2)
          .map((item) =>
            item.kind === "question" ? (
              <Question
                key={item.questionId}
                workspaceId={workspaceId}
                item={item}
              />
            ) : item.kind === "deadline" ? (
              <Deadline
                key={`${item.path}:${item.due}`}
                workspaceId={workspaceId}
                item={item}
              />
            ) : (
              <Conflict
                key={`${item.cardId}:${item.field}`}
                workspaceId={workspaceId}
                item={item}
              />
            ),
          )}
      </div>
      {open && items.length > 2 ? (
        <Pager start={start} total={items.length} setOffset={setOffset} />
      ) : null}
    </section>
  );
}

function Pager({
  start,
  total,
  setOffset,
}: {
  start: number;
  total: number;
  setOffset: (n: number) => void;
}) {
  const { t } = useTranslation("rooms");
  return (
    <div className="flex items-center justify-between text-xs text-accent">
      <button
        type="button"
        className="icon-btn"
        disabled={!start}
        aria-label={t("library.links.previous")}
        onClick={() => setOffset(start - 2)}
      >
        ←
      </button>
      <span aria-live="polite" className="num">
        {start + 1}–{Math.min(total, start + 2)} / {total}
      </span>
      <button
        type="button"
        className="icon-btn"
        disabled={start + 2 >= total}
        aria-label={t("library.links.next")}
        onClick={() => setOffset(start + 2)}
      >
        →
      </button>
    </div>
  );
}
