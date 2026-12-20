import type { DocumentParty } from "@felis/shared";
import { and, asc, eq } from "drizzle-orm";
import type { Masker } from "../activity/record.ts";
import { recordChange } from "../activity/record.ts";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { card, cardAlias, cardFact } from "../db/schema.ts";
import type { StoredDocument } from "../library/document-note.ts";
import { workspaceOfLibrary } from "../library/document-people.ts";
import type { LibraryTarget } from "../library/note-file.ts";
import { isPeopleAdmin } from "../people/card-access.ts";
import type { CardActor } from "../people/card-log.ts";
import { readerOf } from "../people/card-merge.ts";
import { ensureDefaultCircle } from "../people/card-store.ts";

const legalForms = new Set([
  "sa",
  "sas",
  "sasu",
  "sarl",
  "sarls",
  "eurl",
  "sci",
  "snc",
  "selarl",
  "sela",
  "sem",
  "scp",
  "scs",
  "sca",
  "gie",
]);

/**
 * Case, accents, punctuation, word order and company legal forms are ignored
 * when matching a party with a card's name or alias.
 */
export function normalizedPartyName(value: string): string {
  const words = value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  const kept = words.filter((word) => !legalForms.has(word));
  return [...(kept.length > 0 ? kept : words)].sort().join(" ");
}

type CardMatch = { id: string; name: string };

function matchableNames(
  db: Database,
  workspaceId: string,
  owner: string | null,
): Map<string, string> {
  const rows = db
    .select()
    .from(card)
    .where(eq(card.workspaceId, workspaceId))
    .orderBy(asc(card.createdAt), asc(card.id))
    .all()
    .filter((row) => {
      const reader = readerOf(row);
      return reader === null || reader === owner;
    });
  const byName = new Map<string, string>();
  const add = (name: string, id: string) => {
    const key = normalizedPartyName(name);
    if (key !== "" && !byName.has(key)) byName.set(key, id);
  };
  for (const row of rows) {
    add(row.name, row.id);
    const aliases = db
      .select({ name: cardAlias.name })
      .from(cardAlias)
      .where(eq(cardAlias.cardId, row.id))
      .all();
    for (const alias of aliases) add(alias.name, row.id);
  }
  return byName;
}

function factMissing(
  db: Database,
  cardId: string,
  key: string,
  value: string,
): boolean {
  return (
    db
      .select({ id: cardFact.id })
      .from(cardFact)
      .where(
        and(
          eq(cardFact.cardId, cardId),
          eq(cardFact.key, key),
          eq(cardFact.value, value),
        ),
      )
      .get() === undefined
  );
}

function addPartyFacts(
  db: Database,
  cardId: string,
  party: DocumentParty,
  source: { name: string; path: string; at: Date },
): void {
  for (const item of party.data) {
    if (!factMissing(db, cardId, item.key, item.value)) continue;
    db.insert(cardFact)
      .values({
        id: newId(),
        cardId,
        key: item.key,
        value: item.value,
        source: source.name,
        sourceDocPath: source.path,
        confidence: 80,
        addedByMemberId: null,
        addedAt: source.at,
        confirmed: false,
      })
      .run();
  }
}

function createPartyCard(
  db: Database,
  actor: CardActor,
  party: DocumentParty,
  input: {
    name: string;
    owner: string | null;
    originDocPath: string;
    readerMemberId: string;
    at: Date;
  },
): CardMatch {
  const circle = ensureDefaultCircle(actor);
  const ownerMemberId =
    input.owner !== null && !isPeopleAdmin(db, actor.workspaceId, input.owner)
      ? input.owner
      : null;
  const row = {
    id: newId(),
    workspaceId: actor.workspaceId,
    kind: party.kind,
    memberId: null,
    circleId: circle.id,
    name: input.name,
    status: "provisional" as const,
    ownerMemberId,
    originDocPath: input.originDocPath,
    createdByMemberId: input.readerMemberId,
    createdAt: input.at,
  };
  db.insert(card).values(row).run();
  return { id: row.id, name: row.name };
}

function cardNames(db: Database, workspaceId: string): Map<string, string> {
  return new Map(
    db
      .select({ id: card.id, name: card.name })
      .from(card)
      .where(eq(card.workspaceId, workspaceId))
      .all()
      .map((row) => [row.id, row.name] as const),
  );
}

export type LinkedDocument = {
  people: string[];
  names: string[];
};

/** Links a read document's parties to cards, creating provisional ones. */
export function linkDocumentParties(input: {
  db: Database;
  target: LibraryTarget;
  path: string;
  document: StoredDocument;
  parties: readonly DocumentParty[];
  readerMemberId: string;
  masker: Masker;
}): LinkedDocument {
  const { db, target, path, document, parties, readerMemberId } = input;
  // A personal library is its owner's alone, and admins read every card: its
  // documents never feed workspace cards (D-301).
  if (typeof target !== "string" && target.kind === "agent") {
    return { people: [...document.people], names: [] };
  }
  const workspaceId = workspaceOfLibrary(db, target);
  const at = new Date();
  return db.transaction(() => {
    const actor: CardActor = {
      db,
      workspaceId,
      memberId: readerMemberId,
      masker: input.masker,
    };
    const byName = matchableNames(db, workspaceId, document.addedBy);
    const namesById = cardNames(db, workspaceId);
    const linked: CardMatch[] = [];
    for (const party of parties) {
      const name = party.name.trim();
      if (name === "") continue;
      let match: CardMatch | undefined;
      const key = normalizedPartyName(name);
      const foundId = key === "" ? undefined : byName.get(key);
      if (foundId !== undefined) {
        match = { id: foundId, name: namesById.get(foundId) ?? name };
      } else {
        const created = createPartyCard(db, actor, party, {
          name,
          owner: document.addedBy,
          originDocPath: path,
          readerMemberId,
          at,
        });
        match = created;
        namesById.set(created.id, created.name);
        if (key !== "" && !byName.has(key)) byName.set(key, created.id);
      }
      if (!linked.some((one) => one.id === match.id)) linked.push(match);
      addPartyFacts(db, match.id, party, {
        name: document.name,
        path,
        at,
      });
    }
    const people = [...document.people];
    for (const one of linked) {
      if (!people.includes(one.id)) people.push(one.id);
    }
    const names = linked.map((one) => one.name);
    // The log says what the document says, not which card it matched: a
    // matched card's own name may be one the uploader cannot see.
    const said = parties.map((party) => party.name.trim()).filter(Boolean);
    recordChange(db, input.masker, {
      workspaceId,
      kind: "library",
      objectType: "document",
      objectId: path,
      summaryKey: "documentClassified",
      summaryParams: { name: document.name, people: said.join(", ") },
      after: { parties: said },
      agentMemberId: readerMemberId,
      forMemberId: null,
      allowedBy: { type: "rule" },
    });
    return { people, names };
  });
}
