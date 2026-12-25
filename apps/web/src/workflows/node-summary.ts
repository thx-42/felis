import type { WorkflowNode } from "@felis/shared";
import type { TFunction } from "i18next";
import { currentLocale } from "../i18n/i18n.ts";
import { scheduleHeadline } from "./schedule-phrase.ts";

const MAX = 40;

type TriggerNode = Extract<
  WorkflowNode,
  { type: "schedule" | "mail" | "webhook" | "calendar" | "manual" }
>;
type ActionNode = Extract<
  WorkflowNode,
  { type: "bash" | "http" | "mcp" | "read_file" }
>;
type LogicNode = Extract<WorkflowNode, { type: "if" | "wait" }>;
type AiNode = Extract<WorkflowNode, { type: "agent" | "quarantine" }>;
type OutputNode = Extract<
  WorkflowNode,
  { type: "message" | "notify" | "calendar_event" }
>;

/** One line of text, cut after 40 characters. */
function clip(value: string): string {
  const line = value.trim().replace(/\s+/g, " ");
  return line.length > MAX ? line.slice(0, MAX).trimEnd() : line;
}

function firstLine(script: string): string {
  return script.split("\n")[0] ?? "";
}

type SensorName = (id: string) => string | undefined;

function triggerSummary(
  node: TriggerNode,
  t: TFunction<"workflows">,
  sensorName: SensorName,
): string {
  switch (node.type) {
    case "schedule":
      return scheduleHeadline(node.config.cron, t, currentLocale());
    case "mail":
    case "webhook":
    case "calendar":
      return t("summary.sensor", {
        sensor: sensorName(node.config.sensor) ?? node.config.sensor,
      });
    case "manual":
      return t("summary.manual");
  }
}

function actionSummary(node: ActionNode, t: TFunction<"workflows">): string {
  switch (node.type) {
    case "bash":
      return t("summary.bash", {
        computer: node.config.computer,
        script: clip(firstLine(node.config.script)),
      });
    case "http":
      return t("summary.http", {
        method: node.config.method,
        url: clip(node.config.url),
      });
    case "mcp":
      return t("summary.mcp", {
        server: node.config.server,
        tool: node.config.tool,
      });
    case "read_file":
      return t("summary.readFile", { path: node.config.path });
  }
}

function logicSummary(node: LogicNode, t: TFunction<"workflows">): string {
  switch (node.type) {
    case "if":
      return node.config.mode === "rule"
        ? t("summary.ifRule", {
            operator: t(`operators.${node.config.operator}`),
            expected: node.config.expected,
          })
        : t("summary.ifQuestion", { question: clip(node.config.question) });
    case "wait":
      return "minutes" in node.config
        ? t("summary.waitMinutes", { minutes: node.config.minutes })
        : t("summary.waitUntil", { until: node.config.until });
  }
}

function aiSummary(node: AiNode, t: TFunction<"workflows">): string {
  switch (node.type) {
    case "agent":
      return t("summary.agent", {
        agent: node.config.agent,
        instructions: clip(node.config.instructions),
      });
    case "quarantine":
      return node.config.fields.length > 0
        ? t("summary.quarantineFields", { agent: node.config.agent })
        : t("summary.quarantine", { agent: node.config.agent });
  }
}

function outputSummary(node: OutputNode, t: TFunction<"workflows">): string {
  switch (node.type) {
    case "message": {
      const { config } = node;
      const where =
        config.destination.kind === "dm"
          ? t("summary.messageDm", {
              agent: config.agent,
              human: config.destination.human,
            })
          : t("summary.messageRoom", { agent: config.agent });
      // An agent moved it on a human's word: the canvas says who and when.
      if (!config.moved) return where;
      const date = new Date(config.moved.at).toLocaleDateString(
        currentLocale(),
        {
          day: "numeric",
          month: "short",
        },
      );
      return `${where} · ${t("summary.moved", { handle: config.moved.by, date })}`;
    }
    case "notify":
      return t("summary.notify", {
        human: node.config.human,
        title: node.config.title,
      });
    case "calendar_event":
      return t("summary.calendarEvent", { title: node.config.title });
  }
}

export function nodeSummary(
  node: WorkflowNode,
  t: TFunction<"workflows">,
  sensorName: SensorName = () => undefined,
): string {
  switch (node.type) {
    case "schedule":
    case "mail":
    case "webhook":
    case "calendar":
    case "manual":
      return triggerSummary(node, t, sensorName);
    case "bash":
    case "http":
    case "mcp":
    case "read_file":
      return actionSummary(node, t);
    case "if":
    case "wait":
      return logicSummary(node, t);
    case "agent":
    case "quarantine":
      return aiSummary(node, t);
    case "message":
    case "notify":
    case "calendar_event":
      return outputSummary(node, t);
  }
}
