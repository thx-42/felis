import { type Discovery, discoveriesSchema, type Entity } from "@felis/shared";
import { and, eq, gt, isNull, lte } from "drizzle-orm";
import type { Database } from "../db/database.ts";
import {
  cardFact,
  documentRelation,
  followUp,
  personQuestion,
} from "../db/schema.ts";
import { workspaceTimezone } from "../db/workspace-timezone.ts";
import { entities } from "../documents/entities.ts";
import { addDays } from "../follow-ups/times.ts";
import type { CardViewer } from "../people/card-access.ts";
import { listQuestions } from "../people/card-questions.ts";
import { factPayloadSchema } from "../people/fact-question.ts";
import type { StoredDocument } from "./document-note.ts";
import { type DocumentDeps, listStoredDocuments } from "./document-people.ts";
import { type Indexed, indexedCards } from "./knowledge-index.ts";
import { changingLibrary } from "./library-lock.ts";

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
  const rows = db
    .select({ path: documentRelation.path, question: personQuestion })
    .from(documentRelation)
    .innerJoin(
      personQuestion,
      eq(documentRelation.questionId, personQuestion.id),
    )
    .where(
      and(
        eq(documentRelation.libraryKey, workspaceId),
        isNull(personQuestion.answer),
      ),
    )
    .orderBy(personQuestion.createdAt)
    .all();
  for (const { path, question } of rows) {
    const doc = docs.get(path);
    const card = question.cardId && cards.get(question.cardId);
    if (!doc || !card || !open.has(question.id)) continue;
    const { key, value, confidence } = factPayloadSchema.parse(
      question.payload,
    );
    const [party = "", ...proof] = value.split(" — ");
    result.push({
      kind: "question",
      questionId: question.id,
      cardId: card.id,
      name: card.label,
      path,
      documentTitle: doc.title ?? doc.name,
      relation: key.split(" · ")[0] ?? key,
      party,
      evidence: proof.join(" — "),
      confidence,
    });
  }
  return result;
}

function deadlines(
  db: Database,
  { workspaceId, memberId }: Access,
  docs: Documents,
) {
  const today = new Intl.DateTimeFormat("sv-SE", {
    timeZone: workspaceTimezone(db, workspaceId),
  }).format(new Date());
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
  for (const {
    docPath: path,
    dueDate: due,
    title,
    question,
    cardId,
    status,
  } of rows) {
    const doc = docs.get(path);
    if (doc && due && status !== "dismissed")
      result.push({
        kind: "deadline",
        path,
        documentTitle: doc.title ?? doc.name,
        due,
        title,
        question,
        cardId,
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
      for (const item of card.values) {
        if (item.kind !== field) continue;
        const source = sources.get(item.source) ?? item.source;
        origins.add(source);
        values.set(item.value, { ...item, source });
      }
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
