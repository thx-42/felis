import type { SidebarMember, WorkflowGraph, WorkflowNode } from "@felis/shared";
import { triggerTypes } from "@felis/shared";
import type { TFunction } from "i18next";
import { scheduleHeadline } from "./schedule-phrase.ts";

export type TriggerNode = Extract<
  WorkflowNode,
  { type: "schedule" | "mail" | "webhook" | "calendar" | "manual" }
>;

export type TriggerConfig = TriggerNode["config"];

/** The node a step is built from, in the words of the list and the phrase. */
export function isTriggerNode(node: WorkflowNode): node is TriggerNode {
  return (triggerTypes as readonly string[]).includes(node.type);
}

export function triggerOf(graph: WorkflowGraph): TriggerNode | undefined {
  return graph.nodes.find(isTriggerNode);
}

export function stepLabel(node: WorkflowNode, t: TFunction<"workflows">) {
  return node.label ?? t(`steps.${node.type}`);
}

export function sensorNameOf(
  sensors: readonly { id: string; name: string }[],
  id: string,
): string {
  return sensors.find((sensor) => sensor.id === id)?.name ?? id;
}

export function triggerHeadline(
  node: TriggerNode,
  t: TFunction<"workflows">,
  language: string,
  sensors: readonly { id: string; name: string }[] = [],
): string {
  switch (node.type) {
    case "schedule":
      return scheduleHeadline(node.config.cron, t, language);
    case "mail":
      return t("trigger.headline.mail", {
        sensor: sensorNameOf(sensors, node.config.sensor),
      });
    case "webhook":
      return t("trigger.headline.webhook", {
        sensor: sensorNameOf(sensors, node.config.sensor),
      });
    case "calendar":
      return t("trigger.headline.calendar", {
        sensor: sensorNameOf(sensors, node.config.sensor),
      });
    case "manual":
      return t("trigger.headline.manual");
  }
}

/** The first agent named by a block of the graph, for its face. */
export function primaryAgentHandle(graph: WorkflowGraph): string | undefined {
  for (const node of graph.nodes) {
    if (
      node.type === "agent" ||
      node.type === "quarantine" ||
      node.type === "message"
    ) {
      if (node.config.agent !== "") return node.config.agent;
    }
    if (node.type === "if" && node.config.mode === "model") {
      if (node.config.agent !== "") return node.config.agent;
    }
  }
  return undefined;
}

/** A colour per family of block, as the mockup colours the steps. */
export function familyHue(type: WorkflowNode["type"]): number {
  switch (type) {
    case "schedule":
    case "mail":
    case "webhook":
    case "calendar":
    case "manual":
      return 140;
    case "bash":
    case "http":
    case "mcp":
    case "read_file":
      return 200;
    case "if":
    case "wait":
      return 255;
    case "agent":
    case "quarantine":
      return 305;
    case "message":
    case "notify":
    case "calendar_event":
      return 50;
  }
}

export function memberForAgent(
  members: readonly SidebarMember[],
  handle: string | undefined,
): SidebarMember | undefined {
  if (handle === undefined) return undefined;
  return members.find(
    (member) => member.kind === "agent" && member.handle === handle,
  );
}
