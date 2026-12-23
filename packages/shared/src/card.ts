import { z } from "zod";
import {
  agentTaglineSchema,
  agentTitleSchema,
  effortSchema,
  fixedEffortSchema,
  handleSchema,
} from "./agent.ts";
import { agentAppearanceSchema, appearanceChangeSchema } from "./appearance.ts";
import { gatewayCardSchema } from "./gateway-card.ts";
import { goalCardSchema } from "./goal.ts";
import { idleReviewCardSchema } from "./idle-review.ts";
import { findingsCardSchema } from "./knowledge.ts";
import { mcpServerConfigSchema, mcpServerNameSchema } from "./mcp.ts";
import { localNetworkCardSchema } from "./network-card.ts";
import { placeCardSchema } from "./place.ts";
import {
  customResourcesSchema,
  projectName,
  projectSchema,
  projectSizeSchema,
} from "./project.ts";
import { workspaceCardSchema } from "./workspace-card.ts";

/** Answers an agent offers to tick under its question. */
export const choicesCardSchema = z.object({
  kind: z.literal("choices"),
  question: z.string().min(1).max(500),
  /** None: an open question, answered in one's own words. */
  options: z.array(z.string().min(1).max(80)).max(20),
  /** One short line per option, shown under it; absent: a bare answer. */
  details: z.array(z.string().max(200)).max(20).optional(),
  multiple: z.boolean(),
  /** What the agent's cat would look like so far. */
  appearance: appearanceChangeSchema.optional(),
  /** One cat per option, drawn beside it. */
  looks: z.array(appearanceChangeSchema).max(12).optional(),
  /** The human passed it without answering; the agent is told so. */
  dismissed: z.boolean().optional(),
});

/** An identity the agent proposes; nothing changes until a human applies it. */
export const profileCardSchema = z.object({
  kind: z.literal("profile"),
  name: z.string().min(1).max(64),
  handle: handleSchema,
  title: z.string().max(40).optional(),
  description: z.string().max(280),
  instructions: z.string().max(20000),
  appearance: agentAppearanceSchema,
  applied: z.boolean(),
});

/**
 * An agent an agent proposes to create: nothing exists until a human has
 * changed what they want on the card and accepted it. Provider and model left
 * out are the proposer's own.
 */
export const agentCardSchema = z.object({
  kind: z.literal("agent"),
  handle: handleSchema,
  name: z.string().min(1).max(64),
  title: agentTitleSchema.optional(),
  description: agentTaglineSchema,
  /** The system prompt of the new agent. */
  instructions: z.string().max(20000),
  appearance: agentAppearanceSchema,
  provider: z.string().min(1).optional(),
  model: z.string().min(1).optional(),
  effort: effortSchema.optional(),
  /** Its own computer, and whether each command asks a human first. */
  computer: z.boolean(),
  access: z.enum(["ask", "full"]),
  reason: z.string().max(280).optional(),
  /** Set once a human accepted it: the agent that now exists. */
  createdHandle: handleSchema.optional(),
});

/** What a human sends when accepting the card, as they left it. */
export const applyAgentCardSchema = z.strictObject({
  handle: handleSchema,
  name: z.string().trim().min(1).max(64),
  title: agentTitleSchema.optional(),
  description: agentTaglineSchema,
  instructions: z.string().max(20000),
  appearance: agentAppearanceSchema,
  provider: z.string().min(1),
  model: z.string().min(1),
  effort: effortSchema.optional(),
  effortMax: fixedEffortSchema.optional(),
  computer: z.boolean(),
  access: z.enum(["ask", "full"]),
});

/** The components of the A2UI 1.0 basic catalog (D-047). */
export const uiComponentNames = [
  "Row",
  "Column",
  "List",
  "Card",
  "Tabs",
  "Modal",
  "Divider",
  "Text",
  "Image",
  "Icon",
  "Video",
  "AudioPlayer",
  "Button",
  "TextField",
  "CheckBox",
  "ChoicePicker",
  "Slider",
  "DateTimeInput",
] as const;

/** One A2UI component: its other properties depend on its kind. */
export const uiComponentSchema = z.looseObject({
  id: z.string().min(1).max(64),
  component: z.enum(uiComponentNames),
});

/** What a human sent from an interface: the button's event and its data. */
export const uiActionSchema = z.strictObject({
  action: z.string().min(1).max(64),
  context: z.record(z.string(), z.unknown()),
});

/** An interface an agent shows, in A2UI 1.0 (D-047). */
export const uiCardSchema = z.object({
  kind: z.literal("ui"),
  title: z.string().min(1).max(120).optional(),
  /** Flat list, `root` first; children are referred to by id. */
  components: z
    .array(uiComponentSchema)
    .min(1)
    .max(100)
    .refine((list) => list.some((item) => item.id === "root"), {
      message: "a component must have the id root",
    }),
  data: z.record(z.string(), z.unknown()),
  /** The action a human sent from it, once sent. */
  answer: uiActionSchema.optional(),
});

/** Beyond this, generated HTML is too big to keep in a message. */
export const htmlMaxLength = 100_000;

/** What `felis.send(text)` may send from generated HTML (D-047). */
export const htmlSendMaxLength = 2_000;

/** Free HTML an agent shows, run in a sandboxed frame (D-047). */
export const htmlCardSchema = z.object({
  kind: z.literal("html"),
  title: z.string().min(1).max(120).optional(),
  /** One-line factual summary of what the page shows, for later turns. */
  summary: z.string().min(1).max(240).optional(),
  html: z.string().min(1).max(htmlMaxLength),
  /** How many times the page sent a message, so the model knows. */
  sent: z.number().int().nonnegative().optional(),
});

/**
 * The agent hands its computer to the human, for what it cannot do alone:
 * signing in without credentials in the vault, a captcha, a second factor.
 */
export const handoverCardSchema = z.object({
  kind: z.literal("handover"),
  reason: z.string().min(1).max(500),
  /** The page the agent left open for the human, if any. */
  url: z.url().max(2000).optional(),
  /** That page's title, shown instead of its address. */
  title: z.string().min(1).max(300).optional(),
  dismissed: z.boolean().optional(),
});

/** What a human says, by a button, once they had the computer. */
export const handoverAnswerSchema = z.strictObject({
  outcome: z.enum(["done", "failed"]),
});

export type HandoverOutcome = z.infer<typeof handoverAnswerSchema>["outcome"];

/** One value a human types to connect a proposed MCP server. */
export const mcpCardFieldSchema = z.object({
  /** The header or variable it fills; for the catalog, the input's name. */
  key: z.string().min(1).max(128),
  label: z.string().min(1).max(80),
  secret: z.boolean(),
  /** Written before the value, such as `Bearer `. */
  prefix: z.string().max(40).optional(),
});

/**
 * An MCP server an agent proposes, already configured: nothing is added until
 * a human accepts it, and the secrets are typed by them, never by the agent.
 */
export const mcpCardSchema = z.object({
  kind: z.literal("mcp"),
  title: z.string().min(1).max(80),
  reason: z.string().max(280).optional(),
  /** An entry of our catalog; otherwise `server` says what to add. */
  official: z.string().max(40).optional(),
  server: z
    .object({ name: mcpServerNameSchema, config: mcpServerConfigSchema })
    .optional(),
  fields: z.array(mcpCardFieldSchema).max(8),
  /** How to get the values and what to do next, in Markdown. */
  guide: z.string().max(4000).optional(),
  /** The servers it added, once a human accepted it. */
  applied: z.array(mcpServerNameSchema).optional(),
});

export const applyMcpCardSchema = z.strictObject({
  values: z.record(z.string().max(128), z.string().max(4000)),
  agents: z.array(z.string().max(100)).max(200),
});

/**
 * A project an agent proposes, already sized: nothing is created until a
 * human accepts it, after changing what they want.
 */
export const projectCardSchema = z.object({
  kind: z.literal("project"),
  name: projectName,
  reason: z.string().max(280).optional(),
  size: projectSizeSchema,
  custom: customResourcesSchema.optional(),
  idleMinutes: z.union([
    z.literal(15),
    z.literal(60),
    z.literal(240),
    z.null(),
  ]),
  /** A repository to clone instead of an empty project. */
  cloneUrl: z.string().max(2000).optional(),
  /** The project created from it, once a human accepted it. */
  applied: z.object({ projectId: z.string() }).optional(),
});

/** A proposed project, once a human created and started it. */
export const acceptedProjectCardSchema = z.object({
  card: projectCardSchema,
  project: projectSchema,
});

/**
 * A workflow an agent drafted: the card points to the proposal, which holds
 * the graph and whether a human accepted it.
 */
export const workflowCardSchema = z.object({
  kind: z.literal("workflow"),
  proposalId: z.string().min(1).max(64),
});

export type WorkflowCard = z.infer<typeof workflowCardSchema>;

export const cardSchema = z.discriminatedUnion("kind", [
  workflowCardSchema,
  mcpCardSchema,
  projectCardSchema,
  choicesCardSchema,
  profileCardSchema,
  agentCardSchema,
  uiCardSchema,
  htmlCardSchema,
  handoverCardSchema,
  goalCardSchema,
  idleReviewCardSchema,
  findingsCardSchema,
  placeCardSchema,
  workspaceCardSchema,
  gatewayCardSchema,
  localNetworkCardSchema,
]);

export const birthSchema = z.strictObject({
  /** A personal agent follows its human into every workspace. */
  personal: z.boolean().optional(),
  provider: z.string().min(1),
  model: z.string().min(1),
});

export const birthResponseSchema = z.object({
  agentId: z.string(),
  threadId: z.string(),
});

export const applyProfileSchema = z.strictObject({
  name: z.string().trim().min(1).max(64),
  handle: handleSchema,
  appearance: agentAppearanceSchema,
  /** The proposal being accepted, which also brings its description. */
  messageId: z.string().min(1).optional(),
});

export type ChoicesCard = z.infer<typeof choicesCardSchema>;
export type ProfileCard = z.infer<typeof profileCardSchema>;
export type AgentCard = z.infer<typeof agentCardSchema>;
export type ApplyAgentCard = z.infer<typeof applyAgentCardSchema>;
export type UiCard = z.infer<typeof uiCardSchema>;
export type UiAction = z.infer<typeof uiActionSchema>;
export type HtmlCard = z.infer<typeof htmlCardSchema>;
export type Card = z.infer<typeof cardSchema>;
export type McpCard = z.infer<typeof mcpCardSchema>;
export type ProjectCard = z.infer<typeof projectCardSchema>;
export type McpCardField = z.infer<typeof mcpCardFieldSchema>;
export type ApplyMcpCard = z.infer<typeof applyMcpCardSchema>;
export type Birth = z.infer<typeof birthSchema>;
export type BirthResponse = z.infer<typeof birthResponseSchema>;
export type ApplyProfile = z.infer<typeof applyProfileSchema>;
