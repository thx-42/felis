import type { WorkflowNode } from "@felis/shared";
import { useParams } from "@tanstack/react-router";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { useSidebar } from "../app-views/queries.ts";
import { useMe } from "../onboarding/queries.ts";

export type StepContext = {
  /** Who the sentence is about: its steps need no name. */
  agent: string | undefined;
  /** The reader's handle: « te », not their name. */
  me: string | undefined;
  personName: (handle: string) => string;
  roomName: (id: string) => string | undefined;
};

type StepNode = Exclude<
  WorkflowNode,
  { type: "schedule" | "mail" | "webhook" | "calendar" | "manual" }
>;

/** The site a request goes to: its server is always written in full. */
export function siteOf(url: string): string {
  const host = /^https?:\/\/([^/?#]+)/i.exec(url.trim())?.[1] ?? "";
  return host.replace(/^(www|api)\./i, "");
}

const fileOf = (path: string) => path.split("/").filter(Boolean).at(-1) ?? path;

function messageWords(
  { destination }: Extract<StepNode, { type: "message" }>["config"],
  t: TFunction<"workflows">,
  { me, personName, roomName }: StepContext,
): string {
  if (destination.kind === "dm")
    return destination.human === me
      ? t("say.messageMe")
      : t("say.message", { name: personName(destination.human) });
  const room = roomName(destination.roomId);
  return room === undefined
    ? t("say.messageRoom")
    : t("say.messageIn", { room });
}

/**
 * What a step does, as one would say it. Its address, script and instructions stay behind the
 * word: they are read by opening it.
 */
export function stepWords(
  node: StepNode,
  t: TFunction<"workflows">,
  context: StepContext,
): string {
  if (node.label) return node.label;
  switch (node.type) {
    case "http":
      return t(node.config.method === "GET" ? "say.httpGet" : "say.httpSend", {
        site: siteOf(node.config.url),
      });
    case "bash":
      return t("say.bash");
    case "mcp":
      return t("say.mcp", { server: node.config.server });
    case "read_file":
      return t("say.readFile", { file: fileOf(node.config.path) });
    case "if":
      return t("say.if");
    case "wait":
      return "minutes" in node.config
        ? t("say.waitMinutes", { count: node.config.minutes })
        : t("say.waitUntil", { until: node.config.until });
    case "agent":
      return node.config.agent === context.agent
        ? t("say.agent")
        : t("say.otherAgent", { name: context.personName(node.config.agent) });
    case "quarantine":
      return t("say.quarantine");
    case "message":
      return messageWords(node.config, t, context);
    case "notify":
      return node.config.human === context.me
        ? t("say.notifyMe")
        : t("say.notify", { name: context.personName(node.config.human) });
    case "calendar_event":
      return t("say.calendarEvent");
  }
}

/** The words of any step, for an automation run by this agent. */
export function useStepWords(agent: string | undefined) {
  const { t } = useTranslation("workflows");
  const { workspaceId } = useParams({ strict: false });
  const sidebar = useSidebar(workspaceId).data;
  const me = useMe().data?.user.handle;
  return (node: StepNode) =>
    stepWords(node, t, {
      agent,
      me,
      personName: (handle) =>
        sidebar?.members.find((member) => member.handle === handle)
          ?.displayName ?? `@${handle}`,
      roomName: (id) =>
        sidebar?.rooms.find((room) => room.id === id)?.name ?? undefined,
    });
}
