import { type Discovery, discoveriesSchema, type Entity } from "@felis/shared";
import { and, eq, gt, isNull, lte } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import {
  cardFact,
  documentRelation,
  followUp,
  personQuestion,
} from "../db/schema.ts";
import { workspaceToday } from "../db/workspace-timezone.ts";
import { entities } from "../documents/entities.ts";
import { addDays } from "../follow-ups/times.ts";
import type { CardViewer } from "../people/card-access.ts";
import { listQuestions } from "../people/card-questions.ts";
import { libraryThreshold } from "../people/confidence.ts";
import { factPayloadSchema } from "../people/fact-question.ts";
import { matchPayloadSchema } from "../people/match-payload.ts";
import { successive } from "../people/successive.ts";
import type { StoredDocument } from "./document-note.ts";
import type { DocumentDeps } from "./document-people.ts";
import { type Indexed, indexedCards } from "./knowledge-index.ts";
import { changingLibrary } from "./library-lock.ts";
import { listStoredDocuments } from "./stored-documents.ts";

type Access = { workspaceId: string; memberId: string; viewer: CardViewer };
type Documents = Map<string, StoredDocument>;

function questions(
  db: Database,
  { workspaceId, memberId }: Access,
  docs: Documents,
  cards: Map<string, Indexed>,
) {
  const open = new Set(
    listQuestions(db, workspaceId, memberId).map((q) => q.id),
  );
  const result: Discovery[] = [];
  const threshold = libraryThreshold(db, workspaceId);
  const rows = db
    .select()
    .from(personQuestion)
    .where(
      and(
        eq(personQuestion.workspaceId, workspaceId),
        isNull(personQuestion.answer),
      ),
    )
    .orderBy(personQuestion.createdAt)
    .all();
  const relations = new Map(
    db
      .select()
      .from(documentRelation)
      .where(eq(documentRelation.libraryKey, workspaceId))
      .all()
      .map((row) => [row.questionId, row.path]),
  );
  for (const row of rows) {
    const card = row.cardId && cards.get(row.cardId);
    if (!card || !open.has(row.id)) continue;
    if (row.kind === "match") {
      const match = identityQuestion(row, workspaceId, docs, card);
      if (match) result.push(match);
    } else {
      const doc = docs.get(relations.get(row.id) ?? "");
      if (doc)
        result.push(
          relationQuestion(
            row.id,
            card,
            doc,
            factPayloadSchema.parse(row.payload),
            threshold,
            "relation",
          ),
        );
    }
  }
  return [
    ...result,
    ...pendingRelations(db, workspaceId, docs, cards, threshold),
  ];
}
function pendingRelations(
  db: Database,
  workspaceId: string,
  docs: Documents,
  cards: Map<string, Indexed>,
  threshold: number,
) {
  const result: Discovery[] = [];
  const pending = db
    .select({ path: documentRelation.path, fact: cardFact })
    .from(documentRelation)
    .innerJoin(cardFact, eq(documentRelation.factId, cardFact.id))
    .where(
      and(
        eq(documentRelation.libraryKey, workspaceId),
        eq(cardFact.confirmed, false),
      ),
    )
    .orderBy(cardFact.addedAt)
    .all();
  for (const { path, fact } of pending) {
    const doc = docs.get(path),
      card = cards.get(fact.cardId);
    if (doc && card)
      result.push(
        relationQuestion(fact.id, card, doc, fact, threshold, "fact"),
      );
  }
  return result;
}

function relationQuestion(
  questionId: string,
  card: Indexed,
  doc: StoredDocument,
  {
    key,
    value,
    confidence,
  }: { key: string; value: string; confidence: number },
  threshold: number,
  review: "relation" | "fact",
): Discovery {
  const [party = "", ...proof] = value.split(" — ");
  return {
    kind: "question",
    review,
    threshold,
    questionId,
    cardId: card.id,
    name: card.label,
    path: doc.path,
    documentTitle: doc.title ?? doc.name,
    relation: key.split(" · ")[0] ?? key,
    party,
    evidence: proof.join(" — "),
    confidence,
  };
}

function deadlines(
  db: Database,
  { workspaceId, memberId }: Access,
  docs: Documents,
) {
  const today = workspaceToday(db, workspaceId);
  const rows = db
    .select()
    .from(followUp)
    .where(
      and(
        eq(followUp.libraryKey, workspaceId),
        eq(followUp.forMemberId, memberId),
        gt(followUp.dueDate, addDays(today, -7)),
        lte(followUp.dueDate, addDays(today, 45)),
      ),
    )
    .orderBy(followUp.dueDate)
    .all();
  const result: Discovery[] = [];
  for (const { docPath: path, dueDate: due, title, question, status } of rows) {
    const doc = docs.get(path);
    if (doc && due && status !== "dismissed")
      result.push({
        kind: "deadline",
        path,
        documentTitle: doc.title ?? doc.name,
        due,
        title,
        question,
      });
  }
  return result;
}

function conflicts(db: Database, docs: Documents, cards: Map<string, Indexed>) {
  for (const doc of docs.values()) {
    for (const id of doc.people) {
      const card = cards.get(id);
      if (!card) continue;
      // Only what the reader tied to this party: a file's other numbers
      // (customer service, issuer) would raise false conflicts.
      const party = doc.parties.find(
        (p) =>
          p.name.localeCompare(card.label, undefined, {
            sensitivity: "base",
          }) === 0,
      );
      for (const item of party?.data ?? [])
        card.values.push(...entities(item.value, doc.path, item.key));
    }
  }
  const result: Discovery[] = [];
  for (const card of cards.values()) {
    const sources = new Map(
      db
        .select()
        .from(cardFact)
        .where(eq(cardFact.cardId, card.id))
        .all()
        .map((f) => [f.id, f.sourceDocPath ?? f.source]),
    );
    for (const field of ["phone", "email", "address"] as const) {
      const values = new Map<string, Entity>();
      const origins = new Set<string>();
      const dates = new Map<string, string[]>();
      for (const item of card.values) {
        if (item.kind !== field) continue;
        const source = sources.get(item.source) ?? item.source;
        origins.add(source);
        values.set(item.value, { ...item, source });
        const date = docs.get(source)?.date;
        const seen = dates.get(item.value) ?? [];
        dates.set(item.value, date ? [...seen, date] : seen);
      }
      if (field === "address" && successive([...dates.values()])) continue;
      if (values.size > 1 && origins.size > 1)
        result.push({
          kind: "conflict",
          cardId: card.id,
          name: card.label,
          field,
          values: [...values.values()],
        });
    }
  }
  return result;
}

export function discoveries(deps: DocumentDeps, access: Access) {
  const { workspaceId, viewer } = access;
  return changingLibrary(deps.dataDir, workspaceId, async () => {
    const docs = new Map(
      (await listStoredDocuments(deps, workspaceId)).map((doc) => [
        doc.path,
        doc,
      ]),
    );
    const cards = new Map(
      indexedCards(deps.db, workspaceId, viewer).map((card) => [card.id, card]),
    );
    return discoveriesSchema.parse([
      ...questions(deps.db, access, docs, cards),
      ...deadlines(deps.db, access, docs),
      ...conflicts(deps.db, docs, cards),
    ]);
  });
}

function identityQuestion(
  row: typeof personQuestion.$inferSelect,
  workspaceId: string,
  docs: Documents,
  card: Indexed,
): Discovery | undefined {
  const match = matchPayloadSchema.parse(row.payload);
  const doc = docs.get(match.path);
  if (
    !doc ||
    match.libraryKey !== workspaceId ||
    match.file.name !== doc.name ||
    match.file.addedBy !== doc.addedBy
  )
    return;
  return {
    kind: "question",
    review: "match",
    questionId: row.id,
    cardId: card.id,
    name: card.label,
    path: doc.path,
    documentTitle: doc.title ?? doc.name,
    relation: "",
    party: match.party.name,
    evidence: row.question,
    confidence: match.confidence ?? 0,
  };
}
