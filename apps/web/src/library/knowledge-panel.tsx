import { type Knowledge, knowledgeSchema } from "@felis/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { lazy, Suspense, useState } from "react";
import { useTranslation } from "react-i18next";
import { api } from "../lib/api.ts";
import { errorText } from "../settings/errors.ts";
import { Button } from "../ui/button.tsx";
import { base } from "./queries.ts";

const Cloud = lazy(() => import("./knowledge-cloud.tsx"));
type Point = Knowledge["nodes"][number];

function OpenPoint({
  workspaceId,
  node,
}: {
  workspaceId: string;
  node: Point;
}) {
  const params = { workspaceId };
  const label = `${node.label} ↗`;
  if (node.kind === "value") return <span>{node.label}</span>;
  return node.kind === "file" ? (
    <Link
      className="font-medium text-accent wrap-anywhere"
      params={params}
      to="/w/$workspaceId/library"
      search={{ tab: "files", file: node.id }}
    >
      {label}
    </Link>
  ) : (
    <Link
      className="font-medium text-accent wrap-anywhere"
      params={params}
      to="/w/$workspaceId/people"
      search={{ card: node.id }}
    >
      {label}
    </Link>
  );
}

function Neighbors({
  graph,
  id,
  workspaceId,
  filesOnly,
}: {
  graph: Knowledge;
  id: string;
  workspaceId: string;
  filesOnly: boolean;
}) {
  const { t } = useTranslation("rooms");
  const nodes = new Map(graph.nodes.map((n) => [n.id, n]));
  const links = new Map<string, Knowledge["edges"][number]>();
  for (const edge of graph.edges) {
    if (edge.from !== id && edge.to !== id) continue;
    const target = edge.from === id ? edge.to : edge.from;
    const node = nodes.get(target);
    if (!node || (filesOnly && node.kind === "value")) continue;
    const prior = links.get(target);
    if (!prior || prior.kind === "party" || edge.kind === "household")
      links.set(target, edge);
  }
  if (!links.size) return <p className="t3">{t("library.knowledge.empty")}</p>;
  return (
    <ul className="card divide-y divide-line">
      {[...links].map(([key, edge]) => {
        const node = nodes.get(key);
        return node ? (
          <li key={key} className="flex flex-col gap-1 p-3">
            <OpenPoint workspaceId={workspaceId} node={node} />
            <span className="t2 text-sm wrap-anywhere">
              {t(`library.knowledge.${edge.kind}`)} · {edge.evidence} ·{" "}
              {edge.confidence}%
            </span>
          </li>
        ) : null;
      })}
    </ul>
  );
}

export function KnowledgePanel({
  workspaceId,
  path,
}: {
  workspaceId: string;
  path?: string;
}) {
  const { t } = useTranslation(["rooms", "common"]);
  const [selected, select] = useState("");
  const client = useQueryClient();
  const url =
    base(workspaceId) +
    "/knowledge" +
    (path ? `?path=${encodeURIComponent(path)}` : "");
  const key = ["library", workspaceId, "documents", "knowledge"];
  const query = useQuery({
    queryKey: [...key, path],
    queryFn: () => api(url, knowledgeSchema),
  });
  const rebuild = useMutation({
    mutationFn: () => api(url, knowledgeSchema, { method: "POST" }),
    onSuccess: () => client.invalidateQueries({ queryKey: key }),
  });
  const graph = query.data;
  const current =
    graph?.nodes.find((n) => n.id === (path ?? selected)) ?? graph?.nodes[0];
  const error = query.error ?? rebuild.error;
  const loading = <p className="t3">{t("common:loading")}</p>;
  return (
    <section className="flex min-w-0 flex-col gap-3">
      <Button
        size="sm"
        variant="ghost"
        className="self-start"
        disabled={rebuild.isPending}
        onClick={() => rebuild.mutate()}
      >
        {t("library.knowledge.rebuild")}
      </Button>
      {error ? <p role="alert">{errorText(error)}</p> : null}
      {query.isLoading ? loading : null}
      {graph && current ? (
        <>
          {!path ? (
            <>
              <Suspense fallback={loading}>
                <Cloud graph={graph} selected={current.id} onSelect={select} />
              </Suspense>
              <OpenPoint workspaceId={workspaceId} node={current} />
            </>
          ) : null}
          <Neighbors
            graph={graph}
            id={current.id}
            workspaceId={workspaceId}
            filesOnly={!!path}
          />
        </>
      ) : graph ? (
        <p>{t("library.knowledge.empty")}</p>
      ) : null}
    </section>
  );
}
