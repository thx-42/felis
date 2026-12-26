// @vitest-environment happy-dom
import {
  type NotesGraph,
  noteSummarySchema,
  notesGraphSchema,
  z,
} from "@felis/shared";
import { act } from "react";
import { expect, test, vi } from "vitest";
import {
  buttonByText,
  cleanBetweenTests,
  json,
  show,
  waitFor,
} from "./files-testing.tsx";
import { NotesBrowser } from "./notes-browser.tsx";

cleanBetweenTests();

const notes = z.object({ notes: z.array(noteSummarySchema) }).parse({
  notes: [
    {
      path: "Voyages/Thaïlande",
      title: "Thaïlande",
      updatedAt: "2026-12-20T10:00:00.000Z",
      modifiedBy: "teo",
      linkCount: 1,
    },
    {
      path: "Voyages/Bangkok",
      title: "Bangkok",
      updatedAt: "2026-12-19T10:00:00.000Z",
      modifiedBy: "teo",
      linkCount: 0,
    },
  ],
});

const graph: NotesGraph = notesGraphSchema.parse({
  nodes: [
    { path: "Voyages/Thaïlande", title: "Thaïlande" },
    { path: "Voyages/Bangkok", title: "Bangkok" },
  ],
  edges: [{ from: "Voyages/Thaïlande", to: "Voyages/Bangkok" }],
});

function stub() {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string) => {
      const url = new URL(input, "http://felis.test");
      if (url.pathname.endsWith("/notes/graph")) return json(graph);
      if (url.pathname.endsWith("/notes")) return json(notes);
      return json({});
    }),
  );
}

test("the notes list shows how many links each note has", async () => {
  stub();
  const root = await show(
    <NotesBrowser scope="ws" note={undefined} onOpen={() => undefined} />,
  );
  await waitFor(() => root.textContent?.includes("1 lien") === true);
  expect(root.textContent).toContain("Thaïlande");
  expect(root.textContent).toContain("Bangkok");
});

test("the map view draws every note and touching one opens it", async () => {
  stub();
  const opened: string[] = [];
  const root = await show(
    <NotesBrowser
      scope="ws"
      note={undefined}
      onOpen={(path) => {
        if (path !== undefined) opened.push(path);
      }}
    />,
  );
  await waitFor(() => root.textContent?.includes("Thaïlande") === true);
  await act(async () => buttonByText(root, "Carte").click());
  await waitFor(() => root.querySelector('[title="Bangkok"]') !== null);
  expect(root.querySelectorAll("svg line")).toHaveLength(1);
  const point = root.querySelector<HTMLButtonElement>('[title="Bangkok"]');
  await act(async () => point?.click());
  expect(opened).toEqual(["Voyages/Bangkok"]);
});
