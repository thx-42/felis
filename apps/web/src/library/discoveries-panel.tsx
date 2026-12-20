import type { Discovery } from "@felis/shared";
import { Link as RouterLink } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { useAnswerPersonQuestion } from "../people/people-queries.ts";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";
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
  const answer = useAnswerPersonQuestion(workspaceId, item.questionId);
  const refresh = useRefreshKnowledge(workspaceId);
  const reply = (value: "yes" | "no") =>
    answer.mutate(value, { onSuccess: () => refresh() });
  return (
    <div className="glow flex flex-col gap-2.5 p-3.5">
      <p className="m-0 text-sm leading-normal">
        {t("library.links.question", {
          party: item.party,
          relation: item.relation,
          name: item.name,
        })}
      </p>
      <span className="t3 text-xs">
        {item.evidence ? `${item.evidence} · ` : ""}
        {t("library.links.confidence", { confidence: item.confidence })}
      </span>
      <FileLink
        workspaceId={workspaceId}
        path={item.path}
        title={item.documentTitle}
      />
      {answer.error ? (
        <p role="alert" className="text-xs text-danger">
          {errorText(answer.error)}
        </p>
      ) : null}
      <span className="flex gap-1.5">
        <Button
          size="sm"
          disabled={answer.isPending}
          onClick={() => reply("yes")}
        >
          {t("library.links.yes")}
        </Button>
        <Button
          size="sm"
          variant="ghost"
          disabled={answer.isPending}
          onClick={() => reply("no")}
        >
          {t("library.links.no")}
        </Button>
      </span>
    </div>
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
        <span className="chip num">{items.length}</span>
      </button>
      <div
        className={cn(
          "flex flex-col gap-2.5 overflow-y-auto",
          !open && "hidden",
        )}
      >
        {items.map((item) =>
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
    </section>
  );
}
