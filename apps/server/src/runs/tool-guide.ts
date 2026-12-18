import {
  type AgentFile,
  type Card,
  type HtmlCard,
  type Locale,
  type UiCard,
  type WorkspaceCard,
  workflowNodeOutputs,
} from "@felis/shared";
import { type TextKey, translate } from "../i18n/i18n.ts";

const tools: TextKey[] = [
  "runs:guide.cards",
  "runs:guide.proposeProfile",
  "runs:guide.proposeAgent",
  "runs:guide.proposeMcp",
  "runs:guide.proposeGateway",
  "runs:guide.showUi.intro",
  "runs:guide.showUi.components",
  "runs:guide.showUi.markdown",
  "runs:guide.showUi.button",
  "runs:guide.showHtml.intro",
  "runs:guide.showHtml.send",
  "runs:guide.skills",
];

const birth: TextKey[] = ["runs:guide.birth.steps", "runs:guide.birth.answers"];

/** `bash.output/exit_code, agent.reply, …`: what `{{ node.field }}` may read. */
const outputs = Object.entries(workflowNodeOutputs)
  .filter(([, fields]) => fields.length > 0)
  .map(([type, fields]) => `${type}.${fields.join("/")}`)
  .join(", ");

export function toolGuide(file: AgentFile, locale: Locale): string {
  return [
    ...tools.map((key) => translate(locale, key)),
    translate(locale, "runs:guide.workflows", { outputs }),
    ...(file.header.nascent ? birth : []).map((key) => translate(locale, key)),
  ].join("\n");
}

export function openingLine(file: AgentFile, locale: Locale): string {
  return translate(
    locale,
    file.header.nascent
      ? "runs:guide.opening.nascent"
      : "runs:guide.opening.thread",
  );
}

/** What a past card said, as the model should remember it. */
export function cardAsText(card: Card, locale: Locale): string {
  if (card.kind === "choices") {
    const asked =
      card.options.length === 0
        ? card.question
        : translate(locale, "runs:guide.card.choices", {
            question: card.question,
            options: card.options.join(", "),
          });
    return card.dismissed
      ? translate(locale, "runs:guide.card.dismissed", { asked })
      : asked;
  }
  if (card.kind === "ui") return uiAsText(card, locale);
  if (card.kind === "goal") {
    return translate(locale, "goals:model.card", {
      id: card.goalId,
      title: card.title,
      objective: card.objective,
      criteria: card.criteria.map((one) => `- ${one}`).join("\n"),
    });
  }
  if (card.kind === "workflow") {
    return translate(locale, "runs:guide.card.workflow", {
      id: card.proposalId,
    });
  }
  if (card.kind === "html") return htmlAsText(card, locale);
  if (card.kind === "place") {
    return translate(locale, "runs:guide.card.place", { place: card.place });
  }
  if (card.kind === "workspace") return workspaceAsText(card, locale);
  if (card.kind === "handover") {
    return translate(locale, "runs:guide.card.handover", {
      reason: card.reason,
    });
  }
  if (
    card.kind === "mcp" ||
    card.kind === "gateway" ||
    card.kind === "project"
  ) {
    return proposalAsText(card, locale);
  }
  if (card.kind === "agent") {
    return translate(locale, "runs:guide.card.agent", {
      name: card.name,
      handle: card.handle,
      state: translate(
        locale,
        card.createdHandle
          ? "runs:guide.card.applied"
          : "runs:guide.card.pending",
      ),
    });
  }
  return translate(locale, "runs:guide.card.profile", {
    name: card.name,
    handle: card.handle,
    state: translate(
      locale,
      card.applied ? "runs:guide.card.applied" : "runs:guide.card.pending",
    ),
  });
}

/** The proposals that add something once applied: a server, an app, a project. */
function proposalAsText(
  card: Extract<Card, { kind: "mcp" | "gateway" | "project" }>,
  locale: Locale,
): string {
  const state = (applied: unknown) =>
    translate(
      locale,
      applied ? "runs:guide.card.applied" : "runs:guide.card.pending",
    );
  if (card.kind === "mcp") {
    return translate(locale, "runs:guide.card.mcp", {
      title: card.title,
      state: state(card.applied),
    });
  }
  if (card.kind === "gateway") {
    return translate(locale, "runs:guide.card.gateway", {
      name: card.name,
      state: state(card.applied),
    });
  }
  return translate(locale, "runs:guide.card.project", {
    name: card.name,
    state: state(card.applied),
  });
}

function workspaceAsText(card: WorkspaceCard, locale: Locale): string {
  const outcome =
    card.outcome?.kind === "created"
      ? translate(locale, "runs:guide.card.workspaceCreated")
      : card.outcome?.kind === "declined"
        ? translate(locale, "runs:guide.card.workspaceDeclined")
        : "";
  const name =
    card.outcome?.kind === "created" && card.outcome.name
      ? card.outcome.name
      : card.name;
  return translate(locale, "runs:guide.card.workspace", {
    name,
    outcome,
  });
}

function titled(title: string | undefined, locale: Locale): string {
  return title ? translate(locale, "runs:guide.card.titled", { title }) : "";
}

function htmlAsText(card: HtmlCard, locale: Locale): string {
  const detail = card.summary
    ? translate(locale, "runs:guide.card.htmlSummary", {
        summary: card.summary,
      })
    : "";
  const shown = translate(locale, "runs:guide.card.html", {
    title: titled(card.title, locale),
    length: card.html.length,
    detail,
  });
  return card.sent
    ? translate(locale, "runs:guide.card.htmlSent", {
        shown,
        count: card.sent,
      })
    : shown;
}

function uiAsText(card: UiCard, locale: Locale): string {
  const shown = translate(locale, "runs:guide.card.ui", {
    title: titled(card.title, locale),
    components: card.components.length,
  });
  return card.answer
    ? translate(locale, "runs:guide.card.uiAnswer", {
        shown,
        action: card.answer.action,
      })
    : shown;
}
