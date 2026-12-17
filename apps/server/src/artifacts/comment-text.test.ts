// What the agent reads of a comment made from a page of a design (D-271).
import { afterEach, beforeEach, expect, test } from "vitest";
import type { Database } from "../db/database.ts";
import { newId } from "../db/id.ts";
import { workspace } from "../db/schema.ts";
import { createTestDatabase } from "../db/testing.ts";
import { createArtifact } from "./artifact-store.ts";
import { commentText } from "./comment-text.ts";

let db: Database;
let cleanup: () => Promise<void>;
let workspaceId: string;

beforeEach(async () => {
  ({ db, cleanup } = await createTestDatabase());
  workspaceId = newId();
  const createdAt = new Date();
  db.insert(workspace)
    .values({
      id: workspaceId,
      name: "Atelier",
      icon: "A",
      locale: "fr",
      timezone: "UTC",
      createdAt,
    })
    .run();
});
afterEach(() => cleanup());

const board =
  "<!doctype html><html><head><title>Accueil</title></head><body><h1>Accueil</h1></body></html>";

function poster() {
  const canvas = {
    pages: [
      { id: "screens", name: "Écrans" },
      { id: "later", name: "Plus tard" },
    ],
    boards: [
      { file: "home.html", title: "Accueil", x: 0, y: 0, w: 390, h: 844 },
    ],
  };
  return createArtifact(db, {
    workspaceId,
    kind: "design",
    title: "Affiche",
    visibility: "workspace",
    authorMemberId: null,
    threadId: null,
    ownerUserId: null,
    files: [
      { path: "canvas.json", content: JSON.stringify(canvas) },
      { path: "home.html", content: board },
    ],
  });
}

const said = (page: string | undefined) =>
  commentText(db, poster(), "fr", {
    board: "home.html",
    boardTitle: "Accueil",
    text: "Une page d'aide.",
    page,
  }).bodyMd;

test("the agent hears which page is open, and whether it is empty", () => {
  expect(said("later")).toContain(
    "Une page d'aide.\n\n(Page ouverte : « Plus tard », id « later ». Elle est vide",
  );
  expect(said("screens")).toContain(
    "« Écrans », id « screens ». Place les nouveaux plans",
  );
  // No page, or one the design does not have: the comment alone.
  expect(said(undefined)).not.toContain("Page ouverte");
  expect(said("gone")).not.toContain("Page ouverte");
});
