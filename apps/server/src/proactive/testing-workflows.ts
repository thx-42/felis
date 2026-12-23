import { workflowGraphSchema } from "@felis/shared";
import pino from "pino";
import type { createSignedInApp } from "../api/testing.ts";
import { sequenceModel } from "../runs/testing.ts";
import { createSecretRegistry } from "../secret-registry.ts";
import { workspaceWithMoka } from "./testing.ts";
import { createWorkflowService } from "./workflows.ts";

type Server = Awaited<ReturnType<typeof createSignedInApp>>;

/** A workflow that waits an hour: a run of it holds its place. */
export const waitGraph = workflowGraphSchema.parse({
  nodes: [
    { id: "go", type: "manual", config: {} },
    { id: "pause", type: "wait", config: { minutes: 60 } },
  ],
  edges: [{ from: "go", to: "pause" }],
});

export async function pausing(
  server: Server,
  limits?: {
    maxPerWorkflow?: number;
    maxTotal?: number;
  },
) {
  const { ws, humanId } = await workspaceWithMoka(server);
  const service = createWorkflowService({
    ...server,
    registry: createSecretRegistry(),
    modelFactory: () => sequenceModel([{ text: "" }]).model,
    logger: pino({ level: "silent" }),
    ...(limits ? { limits } : {}),
  });
  const saved = service.save(
    { workspaceId: ws, memberId: humanId },
    { name: "Pause", description: "", graph: waitGraph, active: true },
  );
  return { ws, humanId, service, saved };
}
