import type { DossierEntry } from "@felis/shared";
import { Link as RouterLink } from "@tanstack/react-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Pill } from "../kit/bits.tsx";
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
        className="truncate underline underline-offset-2 hover:text-ink"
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
    <span className="truncate" title={path}>
      {t("library.dossiers.importedSource", { name })}
    </span>
  );
}

function EventProof({
  workspaceId,
  entry,
}: {
  workspaceId: string;
  entry: DossierEntry;
}) {
  const { t } = useTranslation("rooms");
  return (
    <>
      <blockquote className="m-0 text-ink-2 wrap-anywhere">
        « {entry.evidence} »
      </blockquote>
      <span className="flex flex-wrap items-center gap-2 text-ink-3">
        <EventSource workspaceId={workspaceId} path={entry.path} />
        <Pill tone={entry.confirmed ? "good" : "ask"}>
          {entry.confirmed
            ? t("library.dossiers.confirmed")
            : t("library.dossiers.confidence", {
                confidence: entry.confidence,
              })}
        </Pill>
      </span>
    </>
  );
}

function EventReview({
  workspaceId,
  entry,
}: {
  workspaceId: string;
  entry: DossierEntry;
}) {
  const { t } = useTranslation("rooms");
  const review = useReviewDossier(workspaceId);
  const [editing, setEditing] = useState(false);
  const { waiting, choose, undo } = useUndoable(async (id, yes) => {
    await review.mutateAsync({
      id,
      review: { decision: yes ? "confirm" : "reject" },
    });
  });
  if (editing) {
    return (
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
    );
  }
  return (
    <>
      <span className="flex items-center gap-2">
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
      {review.error ? (
        <span role="alert" className="text-danger">
          {errorText(review.error)}
        </span>
      ) : null}
    </>
  );
}

/** One step of a folder; what is not confirmed shows its proof at once. */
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
  const [open, setOpen] = useState(!entry.confirmed);
  const { amountMinor, currency } = entry;
  return (
    <li>
      <button
        type="button"
        className="m-ste"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <time dateTime={entry.date}>
          {formatDay(entry.date, i18n.language)}
        </time>
        <i className={cn(!entry.confirmed && "m-q")} />
        <span>{t(`library.dossiers.kinds.${entry.kind}`)}</span>
        <b>
          {amountMinor === null || currency === null
            ? null
            : formatMoney(amountMinor, currency, i18n.language)}
        </b>
      </button>
      {open ? (
        <div className="m-prf">
          <EventProof workspaceId={workspaceId} entry={entry} />
          {canManage ? (
            <EventReview workspaceId={workspaceId} entry={entry} />
          ) : null}
        </div>
      ) : null}
    </li>
  );
}
