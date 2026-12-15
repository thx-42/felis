import { createHash } from "node:crypto";
import type { WorkflowGraph } from "@felis/shared";

/** What a run depends on: the nodes and links, not where they are drawn. */
export function graphHash(graph: WorkflowGraph): string {
  const nodes = graph.nodes.map(({ id, type, config }) => [id, type, config]);
  const edges = graph.edges.map((e) => [e.from, e.to, e.branch ?? null]);
  return createHash("sha256")
    .update(JSON.stringify([nodes, edges]))
    .digest("hex");
}
