import type { PersonCardDetail } from "@felis/shared";
import { useQueryClient } from "@tanstack/react-query";
import { Link as RouterLink } from "@tanstack/react-router";
import { Fragment, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Pill } from "../kit/bits.tsx";
import { Icon } from "../kit/icon.tsx";
import { cn } from "../lib/cn.ts";
import { errorText } from "../settings/errors.ts";
import { useUndoable } from "./undoable.tsx";
import { verify } from "./verify.ts";

type Fact = PersonCardDetail["facts"][number];

/** The file a fact comes from opens; a conversation or a person is only named. */
function Source({
  workspaceId,
  fact,
  documents,
}: {
  workspaceId: string;
  fact: Fact;
  documents: PersonCardDetail["documents"];
}) {
  const { t } = useTranslation("people");
  const path = fact.sourceDocPath;
  if (!path) return <p>{fact.source}</p>;
  const name =
    documents.find((doc) => doc.path === path)?.name ??
    path.split("/").at(-1) ??
    path;
  return (
    <p>
      <RouterLink
        className="m-src"
        title={t("sources.open")}
        params={{ workspaceId }}
        to="/w/$workspaceId/library"
        search={{ tab: "files", file: path }}
      >
        {name}
      </RouterLink>
    </p>
  );
}

function FactCheck({
  name,
  confidence,
  waiting,
  onChoose,
  onUndo,
}: {
  name: string;
  confidence: number;
  waiting: boolean | undefined;
  onChoose: (yes: boolean) => void;
  onUndo: () => void;
}) {
  const { t } = useTranslation("people");
  if (waiting !== undefined)
    return (
      <span className="m-flx items-center gap-2 text-sm">
        <span className={waiting ? "text-ok" : "m-note"}>
          {t(waiting ? "check.true" : "check.false")}
        </span>
        <button type="button" className="m-bt m-sm" onClick={onUndo}>
          {t("check.undo")}
        </button>
      </span>
    );
  return (
    <span className="m-flx m-pacts">
      <button
        type="button"
        className="m-pc2 m-q m-pchk"
        aria-label={t("check.markTrue", { name })}
        onClick={() => onChoose(true)}
      >
        {t("card.factCheck", { confidence })}
      </button>
      <button
        type="button"
        className="m-ig"
        aria-label={t("check.markFalse", { name })}
        title={t("check.false")}
        onClick={() => onChoose(false)}
      >
        <Icon name="x" />
      </button>
    </span>
  );
}

function FactRow({
  fact,
  name,
  source,
  waiting,
  onChoose,
  onUndo,
}: {
  fact: Fact;
  name: string;
  source: ReactNode;
  waiting: boolean | undefined;
  onChoose: (yes: boolean) => void;
  onUndo: () => void;
}) {
  const { t } = useTranslation("people");
  return (
    <div className="m-row">
      <span className="m-tx">
        {fact.key} : <strong>{fact.value}</strong>
        {source}
      </span>
      {fact.confirmed ? (
        <Pill tone="good">{t("sources.sure")}</Pill>
      ) : (
        <FactCheck
          name={name}
          confidence={fact.confidence}
          waiting={waiting}
          onChoose={onChoose}
          onUndo={onUndo}
        />
      )}
    </div>
  );
}

/** The other names seen, the doubtful ones in amber. */
export function CardAliases({ card }: { card: PersonCardDetail }) {
  const { t } = useTranslation("people");
  if (card.aliases.length === 0) return null;
  return (
    <div className="m-row">
      <span className="m-tx">
        {t("card.alsoCalled")}{" "}
        {card.aliases.map((alias, index) => (
          <Fragment key={alias.name}>
            {index > 0 ? ", " : null}
            <span
              className={cn("font-semibold", !alias.confirmed && "text-warn")}
            >
              {alias.name}
            </span>
          </Fragment>
        ))}
      </span>
    </div>
  );
}

/** What the agents know of the card, with true or false on the doubtful facts. */
export function CardFacts({
  workspaceId,
  card,
}: {
  workspaceId: string;
  card: PersonCardDetail;
}) {
  const client = useQueryClient();
  const { waiting, choose, undo, error } = useUndoable(async (id, yes) => {
    await verify(workspaceId, { kind: "fact", id, cardId: card.id }, yes);
    await client.invalidateQueries({ queryKey: ["people-cards", workspaceId] });
  });
  return (
    <>
      {error ? (
        <p role="alert" className="m-err">
          {errorText(error)}
        </p>
      ) : null}
      {card.facts.map((fact) => (
        <FactRow
          key={fact.id}
          fact={fact}
          name={`${card.name} · ${fact.key}`}
          source={
            <Source
              workspaceId={workspaceId}
              fact={fact}
              documents={card.documents}
            />
          }
          waiting={waiting[fact.id]}
          onChoose={(yes) => choose(fact.id, yes)}
          onUndo={() => undo(fact.id)}
        />
      ))}
    </>
  );
}
