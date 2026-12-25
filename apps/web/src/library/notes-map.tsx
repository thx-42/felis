import type { Knowledge, NotesGraph } from "@felis/shared";
import { lazy, Suspense } from "react";
import { useTranslation } from "react-i18next";
import { errorText } from "../settings/errors.ts";
import { type Family, families } from "./knowledge-point.tsx";
import { type LibraryScope, useNotesGraph } from "./queries.ts";

const KnowledgeMap = lazy(() => import("./knowledge-map.tsx"));
const allFamilies = new Set<Family>(families);

function toKnowledge(graph: NotesGraph): Knowledge {
  return {
    circles: [],
    nodes: graph.nodes.map((note) => ({
      id: note.path,
      label: note.title,
      kind: "file",
    })),
    edges: graph.edges.map((edge) => ({
      from: edge.from,
      to: edge.to,
      kind: "reference",
      label: null,
      confirmed: true,
      evidence: "",
      sources: [],
      confidence: 100,
    })),
  };
}

/** Every note of the library as a point, with a line for each link between two. */
export function NotesMap({
  scope,
  onOpen,
}: {
  scope: LibraryScope;
  onOpen: (path: string) => void;
}) {
  const { t } = useTranslation(["rooms", "common"]);
  const query = useNotesGraph(scope);
  if (query.error)
    return (
      <p role="alert" className="text-danger">
        {errorText(query.error)}
      </p>
    );
  if (query.data === undefined)
    return <p className="m-emp">{t("common:loading")}</p>;
  if (query.data.nodes.length === 0)
    return (
      <div className="m-emp">
        <h2>{t("notes.emptyTitle")}</h2>
        <p>{t("notes.emptyBody")}</p>
      </div>
    );
  return (
    <Suspense fallback={<div className="m-map" />}>
      <KnowledgeMap
        graph={toKnowledge(query.data)}
        focus=""
        onFocus={(path) => {
          if (path !== "") onOpen(path);
        }}
        shown={allFamilies}
        query=""
        view="links"
        legend={false}
        pointIcon="note"
      />
    </Suspense>
  );
}
