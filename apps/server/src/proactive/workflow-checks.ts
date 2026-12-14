import type { Locale, WorkflowGraph, WorkflowNode } from "@felis/shared";
import { and, eq, isNull, or } from "drizzle-orm";
import { isRoom } from "../chat/room-kind.ts";
import type { Database } from "../db/database.ts";
import { agent, channel, handle, member, sensor } from "../db/schema.ts";
import { translate } from "../i18n/i18n.ts";

type Known = {
  agents: Set<string>;
  humans: Set<string>;
  rooms: Set<string>;
  sensors: Set<string>;
};

function known(db: Database, workspaceId: string): Known {
  const handles = db
    .select({ handle: handle.handle, agentId: member.agentId })
    .from(member)
    .innerJoin(
      handle,
      or(eq(handle.agentId, member.agentId), eq(handle.userId, member.userId)),
    )
    // No agent row for a human: nothing is retired there.
    .leftJoin(agent, eq(agent.id, member.agentId))
    .where(and(eq(member.workspaceId, workspaceId), isNull(agent.retiredAt)))
    .all();
  const rooms = db
    .select({ id: channel.id })
    .from(channel)
    .where(and(eq(channel.workspaceId, workspaceId), isRoom()))
    .all();
  const sensors = db
    .select({ id: sensor.id })
    .from(sensor)
    .where(eq(sensor.workspaceId, workspaceId))
    .all();
  return {
    agents: new Set(handles.filter((h) => h.agentId).map((h) => h.handle)),
    humans: new Set(handles.filter((h) => !h.agentId).map((h) => h.handle)),
    rooms: new Set(rooms.map((r) => r.id)),
    sensors: new Set(sensors.map((s) => s.id)),
  };
}

type Ref = { set: keyof Known; value: string };

/** What a node names in the workspace. */
function refsOf(node: WorkflowNode): Ref[] {
  switch (node.type) {
    case "mail":
    case "webhook":
    case "calendar":
    case "calendar_event":
      return [{ set: "sensors", value: node.config.sensor }];
    case "bash":
    case "read_file":
      return [{ set: "agents", value: node.config.computer }];
    case "if":
      return node.config.mode === "model"
        ? [{ set: "agents", value: node.config.agent }]
        : [];
    case "agent":
    case "quarantine":
      return [{ set: "agents", value: node.config.agent }];
    case "notify":
      return [{ set: "humans", value: node.config.human }];
    case "message": {
      const { destination } = node.config;
      return [
        { set: "agents", value: node.config.agent },
        destination.kind === "dm"
          ? { set: "humans", value: destination.human }
          : { set: "rooms", value: destination.roomId },
      ];
    }
    default:
      return [];
  }
}

const missingKey = {
  agents: "runs:model.workflow.noAgent",
  humans: "runs:model.workflow.noHuman",
  rooms: "runs:model.workflow.noRoom",
  sensors: "runs:model.workflow.noSensor",
} as const;

/**
 * What a valid graph names that the workspace does not have, as lines that
 * say what to fix. Empty when everything exists.
 */
export function workspaceIssues(
  db: Database,
  workspaceId: string,
  graph: WorkflowGraph,
  locale: Locale,
): string[] {
  const have = known(db, workspaceId);
  return graph.nodes.flatMap((node) =>
    refsOf(node)
      .filter((ref) => !have[ref.set].has(ref.value))
      .map((ref) =>
        translate(locale, missingKey[ref.set], {
          node: node.id,
          value: ref.value,
        }),
      ),
  );
}
