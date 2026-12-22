import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { DocumentParty } from "@felis/shared";
import { type Database, openDatabase } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { documentText, member, workspace } from "../db/schema.ts";
import { linkDocumentParties } from "./link-parties.ts";
import type { Relation } from "./relations.ts";

/** A party as a reading gives it, sure of its facts. */
export const person = (
  name: string,
  facts: Record<string, string> = {},
): DocumentParty => ({
  name,
  kind: "person",
  role: null,
  about: null,
  data: Object.entries(facts).map(([key, value]) => ({
    key,
    value,
    where: "p. 1",
    group: null,
    highlight: false,
    confidence: 95,
  })),
});
export const company = (name: string): DocumentParty => ({
  ...person(name),
  kind: "company",
});

export type LinkScene = {
  db: Database;
  /** Links the parties of one more document; gives the names of their cards. */
  read(parties: DocumentParty[], relations?: Relation[]): string[];
  close(): void;
};

/** A workspace with its owner, Hugo Vidal, and a reader, on a real database. */
export function linkScene(): LinkScene {
  const folder = mkdtempSync(join(tmpdir(), "felis-link-"));
  const { db, close } = openDatabase(join(folder, "felis.db"));
  const ws = newId();
  db.insert(workspace)
    .values({
      id: ws,
      name: "Test",
      icon: "x",
      locale: "fr",
      timezone: "Europe/Paris",
      createdAt: new Date(),
    })
    .run();
  db.insert(member)
    .values([
      {
        id: "human",
        workspaceId: ws,
        displayName: "Hugo Vidal",
        role: "owner",
      },
      { id: "reader", workspaceId: ws, displayName: "Moka", role: "member" },
    ])
    .run();
  let count = 0;
  return {
    db,
    read(parties, relations = []) {
      count += 1;
      const path = `documents/${count}.pdf`;
      db.insert(documentText)
        .values({ libraryKey: ws, path, status: "read", addedAt: new Date() })
        .run();
      return linkDocumentParties({
        db,
        target: ws,
        path,
        parties,
        relations,
        readerMemberId: "reader",
        document: {
          path,
          name: `${count}.pdf`,
          title: null,
          titleByHuman: false,
          parties: [],
          mediaType: "application/pdf",
          type: null,
          date: "2026-01-01",
          source: "upload",
          summary: null,
          data: [],
          read: null,
          people: [],
          addedBy: "human",
          classifiedBy: "reader",
          notes: [],
          header: {},
        },
        masker: { mask: (text) => text },
      }).names;
    },
    close() {
      close();
      rmSync(folder, { recursive: true, force: true });
    },
  };
}
