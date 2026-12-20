import type { DossierEntry } from "@felis/shared";
import { Link as RouterLink } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { useUndoable, YesNo } from "../people/undoable.tsx";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";
import { DossierCorrection } from "./dossier-correction.tsx";
import { formatDay, formatMoney } from "./dossier-format.ts";
import { useReviewDossier } from "./dossier-queries.ts";

function EventSource({
  workspaceId,
  path,
}: {
  workspaceId: string;
  path: string;
}) {
  const { t } = useTranslation("rooms");
  const name = path.split("/").at(-1) ?? path;
  if (path.startsWith("documents/")) {
    return (
      <RouterLink
        className="t3 truncate text-xs no-underline hover:text-ink"
        title={path}
        aria-label={t("library.dossiers.openSource", { name })}
        params={{ workspaceId }}
        to="/w/$workspaceId/library"
        search={{ tab: "files", file: path }}
      >
        {name}
      </RouterLink>
    );
  }
  return (
    <span className="t3 truncate text-xs" title={path}>
      {t("library.dossiers.importedSource", { name })}
    </span>
  );
}

function EventAmount({
  entry,
  language,
}: {
  entry: DossierEntry;
  language: string;
}) {
  if (entry.amountMinor === null || entry.currency === null) return null;
  return (
    <span className="num ml-auto text-sm font-medium">
      {formatMoney(entry.amountMinor, entry.currency, language)}
    </span>
  );
}

/** One dated event on a dossier's timeline, with its proof and review actions. */
export function DossierEventRow({
  workspaceId,
  entry,
  canManage,
}: {
  workspaceId: string;
  entry: DossierEntry;
  canManage: boolean;
}) {
  const { t, i18n } = useTranslation("rooms");
  const review = useReviewDossier(workspaceId);
  const [editing, setEditing] = useState(false);
  const { waiting, choose, undo } = useUndoable(async (id, yes) => {
    await review.mutateAsync({
      id,
      review: { decision: yes ? "confirm" : "reject" },
    });
  });
  return (
    <li className="relative pl-5">
      <span
        aria-hidden="true"
        className="absolute top-4 left-0 size-2.5 -translate-x-[calc(50%-0.5px)] rounded-full bg-accent"
      />
      <div className="card flex flex-col gap-1.5 p-3">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          <strong className="text-sm">
            {t(`library.dossiers.kinds.${entry.kind}`)}
          </strong>
          <time dateTime={entry.date} className="t3 num text-xs">
            {formatDay(entry.date, i18n.language)}
          </time>
          <EventAmount entry={entry} language={i18n.language} />
        </div>
        <span className="t3 text-xs">
          {entry.issuer} · {entry.reference} ·{" "}
          {t("library.dossiers.confidence", { confidence: entry.confidence })}
        </span>
        <div className="flex flex-wrap items-center gap-2">
          <EventSource workspaceId={workspaceId} path={entry.path} />
          <span
            className={cn("chip", entry.confirmed ? "text-ok" : "text-warn")}
          >
            {entry.confirmed
              ? t("library.dossiers.confirmed")
              : t("library.dossiers.unconfirmed")}
          </span>
        </div>
        <blockquote className="t3 m-0 border-line border-l-2 pl-2 text-xs wrap-anywhere">
          {entry.evidence}
        </blockquote>
        {canManage && !editing ? (
          <span className="flex items-center gap-1.5">
            <YesNo
              name={entry.evidence}
              waiting={waiting[entry.id]}
              disabled={review.isPending}
              onChoose={(yes) => choose(entry.id, yes)}
              onUndo={() => undo(entry.id)}
            />
            {waiting[entry.id] === undefined ? (
              <Button
                size="sm"
                variant="ghost"
                disabled={review.isPending}
                onClick={() => setEditing(true)}
              >
                {t("library.dossiers.actions.correct")}
              </Button>
            ) : null}
          </span>
        ) : null}
        {editing ? (
          <DossierCorrection
            entry={entry}
            pending={review.isPending}
            error={review.error}
            onCancel={() => {
              review.reset();
              setEditing(false);
            }}
            onSubmit={(event) => {
              review.mutate(
                { id: entry.id, review: { decision: "correct", event } },
                { onSuccess: () => setEditing(false) },
              );
            }}
          />
        ) : null}
        {review.error && !editing ? (
          <span role="alert" className="text-xs text-danger">
            {errorText(review.error)}
          </span>
        ) : null}
      </div>
    </li>
  );
}
