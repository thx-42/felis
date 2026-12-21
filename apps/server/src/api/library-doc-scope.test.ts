// "Only theirs": an agent working for someone sees their documents, no other
// document and no note (D-297).
import { forThemKinds } from "@felis/shared";
import { and, eq } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { member } from "../db/schema.ts";
import { libraryTool } from "../library/library-tools.ts";
import { forRequester } from "../permissions/requester.ts";
import { createSecretRegistry } from "../secret-registry.ts";
import { type ReaderScene, readerScene } from "./testing-people-docs.ts";

let scene: ReaderScene | undefined;
afterEach(() => scene?.server.cleanup());

test("an agent working for a reader opens only the reader's documents", async () => {
  scene = await readerScene();
  const { server, leaBrowser, leaMemberId } = scene;
  expect(
    (await scene.upload(leaBrowser, "lea.txt", "Bail de Léa")).status,
  ).toBe(201);
  expect(
    (await scene.upload(server.browser, "teo.txt", "Avis de Teo")).status,
  ).toBe(201);
  const put = await server.browser.get(`${scene.base}/note?path=Journal`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ body: "Note privée" }),
  });
  expect(put.ok).toBe(true);
  const where = reader(scene);
  const asLea = { memberId: leaMemberId, forThem: forThemKinds.reader };
  const listed = await forRequester(asLea, () =>
    libraryTool(where, "search_library", { query: "" }),
  );
  expect(listed.text).toContain("lea");
  expect(listed.text).not.toContain("teo");
  expect(listed.text).not.toContain("Journal");
  const note = await forRequester(asLea, () =>
    libraryTool(where, "read_note", { path: "Journal" }),
  );
  expect(note.failed).toBe(true);
  for (const tool of ["write_note", "delete_note"]) {
    expect(
      (
        await forRequester(asLea, () =>
          libraryTool(where, tool, {
            path: "Journal",
            content: "changed",
            mode: "replace",
          }),
        )
      ).failed,
    ).toBe(true);
  }
  expect(
    (await libraryTool(where, "read_note", { path: "Journal" })).text,
  ).toContain("Note privée");
  const teoPath = (
    await libraryTool(where, "search_library", { query: "" })
  ).text
    .split("\n")
    .map((line) => line.replace(/^- /, ""))
    .find((path) => path.includes("teo"));
  expect(teoPath).toBeDefined();
  expect(
    (
      await leaBrowser.get(
        `${scene.base}/documents/retry?path=${encodeURIComponent(teoPath ?? "")}`,
        { method: "POST" },
      )
    ).status,
  ).toBe(403);
  const other = await forRequester(asLea, () =>
    libraryTool(where, "document_read", { path: teoPath }),
  );
  expect(other.failed).toBe(true);
});

function reader({ server, agentId, ws }: ReaderScene) {
  const seat = server.db
    .select({ id: member.id })
    .from(member)
    .where(and(eq(member.agentId, agentId), eq(member.workspaceId, ws)))
    .get();
  return {
    db: server.db,
    registry: createSecretRegistry(),
    dataDir: server.dataDir,
    workspaceId: ws,
    agentMemberId: seat?.id ?? "",
  };
}
