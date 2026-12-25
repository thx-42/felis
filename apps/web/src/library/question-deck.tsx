import type { Discovery, Knowledge } from "@felis/shared";
import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { IconButton } from "../kit/bits.tsx";
import { skin } from "../kit/hue.ts";
import { Icon } from "../kit/icon.tsx";
import { cn } from "../lib/cn.ts";
import { useUndoable } from "../people/undoable.tsx";
import { verify } from "../people/verify.ts";
import { errorText } from "../settings/errors.ts";
import { FileLink } from "./file-link.tsx";
import { type Family, familyIcon, hues } from "./knowledge-point.tsx";
import { useRefreshKnowledge } from "./knowledge-queries.ts";

export type Asked = Extract<Discovery, { kind: "question" }>;

function familyNamed(graph: Knowledge, id: string, name: string): Family {
  const node =
    graph.nodes.find((n) => n.id === id) ??
    graph.nodes.find((n) => n.label === name && n.kind !== "file");
  return node?.kind === "company" ? "company" : "person";
}

function End({ family, name }: { family: Family; name: string }) {
  return (
    <span className="m-qend" style={skin({ h: hues[family] })}>
      <span className={cn("m-qface", family === "person" && "m-p")}>
        <Icon name={familyIcon[family]} />
      </span>
      <b title={name}>{name}</b>
    </span>
  );
}

/** The question itself, drawn: the two names, and what would tie them. */
function Pair({ item, graph }: { item: Asked; graph: Knowledge }) {
  const known = familyNamed(graph, item.cardId, item.name);
  const match = item.review === "match";
  return (
    <div className="m-qpair" aria-hidden="true">
      <End
        family={match ? known : familyNamed(graph, "", item.party)}
        name={item.party}
      />
      <span className={cn("m-qtie", match && "m-same")}>
        <span>{match ? "=" : item.relation}</span>
      </span>
      <End family={known} name={item.name} />
    </div>
  );
}

/** Sends each answer a few seconds late, and drops the question from the pile at once. */
function useAnswers(workspaceId: string, items: Asked[]) {
  const client = useQueryClient();
  const refresh = useRefreshKnowledge(workspaceId);
  const [answered, setAnswered] = useState<string[]>([]);
  const forget = (id: string) =>
    setAnswered((now) => now.filter((one) => one !== id));
  const { waiting, choose, undo, error } = useUndoable(async (id, yes) => {
    const item = items.find((one) => one.questionId === id);
    if (!item) return;
    try {
      await verify(
        workspaceId,
        {
          kind: item.review === "fact" ? "fact" : "question",
          id,
          cardId: item.cardId,
        },
        yes,
      );
    } catch (failure) {
      forget(id);
      throw failure;
    }
    await Promise.all([
      refresh(),
      client.invalidateQueries({ queryKey: ["people-cards", workspaceId] }),
    ]);
  });
  const last = answered.at(-1);
  return {
    left: items.filter((one) => !answered.includes(one.questionId)),
    last:
      last !== undefined && waiting[last] !== undefined
        ? { id: last, yes: waiting[last] }
        : undefined,
    answer: (id: string, yes: boolean) => {
      setAnswered((now) => [...now, id]);
      choose(id, yes);
    },
    takeBack: (id: string) => {
      undo(id);
      forget(id);
    },
    error,
  };
}

function Steps({
  at,
  total,
  onGo,
}: {
  at: number;
  total: number;
  onGo: (at: number) => void;
}) {
  const { t } = useTranslation("rooms");
  if (total < 2) return null;
  return (
    <span className="m-qsteps">
      <IconButton
        name="back"
        label={t("library.links.previous")}
        disabled={at === 0}
        onClick={() => onGo(at - 1)}
      />
      <span className="num" aria-live="polite">
        {at + 1} / {total}
      </span>
      <IconButton
        name="go"
        label={t("library.links.next")}
        disabled={at === total - 1}
        onClick={() => onGo(at + 1)}
      />
    </span>
  );
}

function Answers({
  title,
  onAnswer,
}: {
  title: string;
  onAnswer: (yes: boolean) => void;
}) {
  const { t } = useTranslation("people");
  return (
    <div className="m-two">
      {[false, true].map((yes) => (
        <button
          key={String(yes)}
          type="button"
          className={cn("m-bt", yes && "m-go")}
          aria-label={t(yes ? "check.markTrue" : "check.markFalse", {
            name: title,
          })}
          onClick={() => onAnswer(yes)}
        >
          {t(yes ? "questions.yes" : "questions.no")}
        </button>
      ))}
    </div>
  );
}

/** One question at a time: answered in one press, taken back in another. */
export function QuestionDeck({
  workspaceId,
  items,
  graph,
}: {
  workspaceId: string;
  items: Asked[];
  graph: Knowledge;
}) {
  const { t } = useTranslation(["rooms", "people"]);
  const [wanted, setWanted] = useState(0);
  const { left, last, answer, takeBack, error } = useAnswers(
    workspaceId,
    items,
  );
  const at = Math.max(0, Math.min(wanted, left.length - 1));
  const item = left[at];
  if (!item && !last && !error) return null;
  const match = item?.review === "match";
  const title = !item
    ? ""
    : match
      ? t("library.links.same", { party: item.party, name: item.name })
      : t("library.links.question", {
          party: item.party,
          relation: item.relation,
          name: item.name,
        });
  return (
    <section className="m-pan m-qdeck" aria-label={t("people:check.title")}>
      <div className="m-qhead">
        <h3>{t("people:check.title")}</h3>
        <Steps at={at} total={left.length} onGo={setWanted} />
      </div>
      {item ? (
        <article key={item.questionId}>
          <h4 className="sr-only">{title}</h4>
          <Pair item={item} graph={graph} />
          <p className="m-qask">
            {t(match ? "library.links.askSame" : "library.links.askTie")}
          </p>
          {!match && item.evidence ? (
            <blockquote title={item.evidence}>{item.evidence}</blockquote>
          ) : null}
          <FileLink
            workspaceId={workspaceId}
            path={item.path}
            title={item.documentTitle}
          />
          <Answers
            title={title}
            onAnswer={(yes) => answer(item.questionId, yes)}
          />
        </article>
      ) : null}
      {last ? (
        <p className="m-qlast" role="status">
          <Icon name={last.yes ? "ok" : "x"} />
          <span>
            {t(last.yes ? "library.links.saidYes" : "library.links.saidNo")}
          </span>
          <button type="button" onClick={() => takeBack(last.id)}>
            {t("people:check.undo")}
          </button>
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-danger">
          {errorText(error)}
        </p>
      ) : null}
    </section>
  );
}
