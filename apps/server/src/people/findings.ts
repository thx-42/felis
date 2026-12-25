import { type FindingsCard, findingsCardSchema } from "@felis/shared";
import { and, eq, isNull } from "drizzle-orm";
import { postMessage } from "../chat/post-message.ts";
import type { Database } from "../db/database.ts";
import {
  card,
  cardFact,
  channel,
  documentRelation,
  personQuestion,
  thread,
} from "../db/schema.ts";
import { translate } from "../i18n/i18n.ts";
import { workspaceLocale } from "../i18n/workspace-locale.ts";
import { docScopeNow, isTheirs } from "../library/doc-scope.ts";
import type { StoredDocument } from "../library/document-note.ts";
import { listStoredDocuments } from "../library/stored-documents.ts";
import { currentRequester } from "../permissions/requester.ts";
import { maySeeCard, viewerOf } from "./card-access.ts";
import { stillRecipient } from "./card-questions.ts";
import type { QuestionRow } from "./card-rows.ts";
import { factPayloadSchema } from "./fact-question.ts";
import { matchPayloadSchema } from "./match-payload.ts";
import { readerMayTell, readerThread } from "./reader-dm.ts";
import { identifiesCard } from "./unsure-fact.ts";

type Destination = {
  db: Database;
  workspaceId: string;
  agentMemberId: string;
  memberId: string;
  threadId?: string;
};
type Item = FindingsCard["items"][number];

function proposal(row: QuestionRow) {
  if (row.kind === "fact") return factPayloadSchema.parse(row.payload);
  const match = matchPayloadSchema.parse(row.payload);
  return {
    key: row.question,
    value: match.party.name,
    sourceDocPath: match.path,
    confidence: match.confidence ?? null,
  };
}

function itemsFor(where: Destination, docs: StoredDocument[]) {
  const { db, workspaceId, agentMemberId, memberId } = where;
  const viewer = viewerOf(db, workspaceId, memberId);
  const sources = new Map(
    docs
      .filter((d) => d.classifiedBy === agentMemberId)
      .map((d) => [d.path, d.title || d.name]),
  );
  const items: Item[] = [];
  function add(
    kind: Item["kind"],
    id: string,
    row: typeof card.$inferSelect,
    info: ReturnType<typeof proposal>,
    author: string | null,
  ) {
    const path = info.sourceDocPath;
    if (!maySeeCard(viewer, row) || items.length >= 20) return;
    if (
      path !== null
        ? !sources.has(path)
        : !where.threadId || author !== agentMemberId
    )
      return;
    items.push({
      kind,
      id,
      cardId: row.id,
      name: row.name,
      key: info.key,
      value: info.value,
      confidence: info.confidence,
      path,
      documentTitle: path ? (sources.get(path) ?? null) : null,
      status: "pending",
    });
  }
  collect(where, add);
  return items;
}

/**
 * After a batch, only what its reader can tell and what matters is worth a
 * message: a tie, or a detail that says who a person is. The registry number
 * of a shop stays marked unsure on its card (D-419).
 */
function worthAsking(
  tied: ReadonlySet<string | null>,
  row: typeof card.$inferSelect,
  fact: typeof cardFact.$inferSelect,
) {
  return tied.has(fact.id) || (row.kind !== "company" && identifiesCard(fact));
}

function collect(
  { db, memberId, workspaceId, threadId }: Destination,
  add: (
    kind: Item["kind"],
    id: string,
    row: typeof card.$inferSelect,
    info: ReturnType<typeof proposal>,
    author: string | null,
  ) => void,
) {
  for (const { q, c } of db
    .select({ q: personQuestion, c: card })
    .from(personQuestion)
    .innerJoin(card, eq(card.id, personQuestion.cardId))
    .where(
      and(
        eq(card.workspaceId, workspaceId),
        eq(personQuestion.workspaceId, workspaceId),
        isNull(personQuestion.answer),
      ),
    )
    .all()) {
    if (
      q.recipientIds.includes(memberId) &&
      stillRecipient(db, workspaceId, memberId, q)
    )
      add("question", q.id, c, proposal(q), q.askedByMemberId);
  }
  const tied = new Set(
    db
      .select({ id: documentRelation.factId })
      .from(documentRelation)
      .where(eq(documentRelation.libraryKey, workspaceId))
      .all()
      .map((one) => one.id),
  );
  for (const { f, c } of db
    .select({ f: cardFact, c: card })
    .from(cardFact)
    .innerJoin(card, eq(card.id, cardFact.cardId))
    .where(
      and(eq(card.workspaceId, workspaceId), eq(cardFact.confirmed, false)),
    )
    .all()) {
    if (threadId || worthAsking(tied, c, f))
      add("fact", f.id, c, f, f.addedByMemberId);
  }
}
export function postFindings(where: Destination, docs: StoredDocument[]) {
  const { db, workspaceId, memberId } = where;
  if (!readerMayTell(where.agentMemberId)) return false;
  const items = itemsFor(where, docs);
  if (!items.length) return false;
  const threadId = where.threadId ?? readerThread(where, memberId);
  if (!threadId) return false;
  postMessage(db, {
    threadId,
    authorMemberId: where.agentMemberId,
    bodyMd: translate(
      workspaceLocale(db, workspaceId),
      "runs:tools.findingsMessage",
    ),
    card: findingsCardSchema.parse({ kind: "findings", items }),
  });
  return true;
}

export async function verifyFindings(where: {
  db: Database;
  dataDir?: string | undefined;
  workspaceId: string;
  agentMemberId: string;
  threadId?: string | undefined;
}) {
  const { db, workspaceId, agentMemberId, threadId } = where;
  if (!threadId) return false;
  const dm = db
    .select({ id: channel.dmMemberId })
    .from(channel)
    .innerJoin(thread, eq(thread.channelId, channel.id))
    .where(
      and(
        eq(thread.id, threadId),
        eq(channel.workspaceId, workspaceId),
        eq(channel.kind, "dm"),
        eq(channel.principalAgentMemberId, agentMemberId),
      ),
    )
    .get();
  if (!dm?.id || dm.id !== currentRequester()?.memberId) return false;
  const docs = where.dataDir
    ? await listStoredDocuments({ db, dataDir: where.dataDir }, workspaceId)
    : [];
  return postFindings(
    { db, workspaceId, agentMemberId, memberId: dm.id, threadId },
    docs.filter((doc) => isTheirs(db, docScopeNow(), doc.header)),
  );
}
