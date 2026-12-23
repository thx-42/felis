import type { Discovery } from "@felis/shared";
import { useQueryClient } from "@tanstack/react-query";
import { Link as RouterLink } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pill } from "../kit/bits.tsx";
import { Icon } from "../kit/icon.tsx";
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
      className="text-ink-2 no-underline hover:text-ink wrap-anywhere"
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
  const why = [
    t(match ? "library.links.similarity" : "library.links.modelEstimate", {
      score: item.confidence,
    }),
    item.threshold
      ? t("library.links.currentThreshold", { threshold: item.threshold })
      : null,
  ]
    .filter(Boolean)
    .join(" ");
  return (
    <article className="m-pan wrap-anywhere">
      <div className="m-flx">
        <span className="m-gr">{title}</span>
        <span title={why}>
          <Pill tone="ask">
            {t("library.links.score", { score: item.confidence })}
          </Pill>
        </span>
      </div>
      {!match && item.evidence ? <p>{item.evidence}</p> : null}
      <p>
        <FileLink
          workspaceId={workspaceId}
          path={item.path}
          title={item.documentTitle}
        />
      </p>
      <YesNo
        keys
        name={title}
        waiting={waiting[id]}
        onChoose={(yes) => choose(id, yes)}
        onUndo={() => undo(id)}
      />
      {error ? (
        <p role="alert" className="text-danger">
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
    <div className="m-rmk">
      <span>
        {t("library.links.deadline", {
          title: item.title,
          date: documentDate(item.due, i18n.language),
        })}
      </span>
      {item.question ? <p>{item.question}</p> : null}
      <p>
        <FileLink
          workspaceId={workspaceId}
          path={item.path}
          title={item.documentTitle}
        />
      </p>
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
    <div className="m-rmk">
      <span>
        {t(`library.links.conflict.${item.field}`, { name: item.name })}
      </span>
      {item.values.map((value) => (
        <p key={value.value}>
          {value.label}, {value.source.split("/").at(-1)}
        </p>
      ))}
      <div className="m-two">
        <RouterLink
          className="m-bt no-underline"
          params={{ workspaceId }}
          to="/w/$workspaceId/people"
          search={{ card: item.cardId }}
        >
          {t("library.links.openCard")}
        </RouterLink>
      </div>
    </div>
  );
}

/** What stands out in the files: links to confirm, near deadlines, details that disagree. */
export function DiscoveriesPanel({ workspaceId }: { workspaceId: string }) {
  const { t } = useTranslation("rooms");
  const items = useDiscoveries(workspaceId).data ?? [];
  const [offset, setOffset] = useState(0);
  const start = Math.min(
    offset,
    Math.max(0, Math.floor((items.length - 1) / 2) * 2),
  );
  if (!items.length) return null;
  const page = items.slice(start, start + 2);
  const remarks = page.filter((item) => item.kind !== "question");
  return (
    <section aria-label={t("library.links.noticed")}>
      {page.map((item) =>
        item.kind === "question" ? (
          <Question
            key={item.questionId}
            workspaceId={workspaceId}
            item={item}
          />
        ) : null,
      )}
      {remarks.length ? (
        <div className="m-pan">
          <h3>{t("library.links.noticed")}</h3>
          {remarks.map((item) =>
            item.kind === "deadline" ? (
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
      ) : null}
      {items.length > 2 ? (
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
    <div className="flex items-center justify-between text-sm text-ink-2">
      <button
        type="button"
        className="m-ig"
        disabled={!start}
        aria-label={t("library.links.previous")}
        onClick={() => setOffset(start - 2)}
      >
        <Icon name="back" />
      </button>
      <span aria-live="polite" className="num">
        {start + 1}–{Math.min(total, start + 2)} / {total}
      </span>
      <button
        type="button"
        className="m-ig"
        disabled={start + 2 >= total}
        aria-label={t("library.links.next")}
        onClick={() => setOffset(start + 2)}
      >
        <Icon name="go" />
      </button>
    </div>
  );
}
