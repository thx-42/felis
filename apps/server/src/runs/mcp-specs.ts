import { foundToolCaller, type Locale } from "@felis/shared";
import { jsonSchema, type Schema } from "ai";
import { z } from "zod";
import { translate } from "../i18n/i18n.ts";
import { browserCommand } from "../mcp/officials.ts";
import type { McpRunTool } from "./mcp-catalog.ts";

/** Above this, the agent searches its tools instead of receiving them all. */
export const searchAbove = 40;

export const findToolsName = "find_tools";

const foundLimit = 10;

export type McpSpec = { description: string; inputSchema: Schema<unknown> };

/** Core Playwright tools kept directly in the model's tool list (D-277). */
const coreBrowserTools = new Set([
  "browser_navigate",
  "browser_navigate_back",
  "browser_snapshot",
  "browser_find",
  "browser_click",
  "browser_type",
  "browser_fill_form",
  "browser_press_key",
  "browser_select_option",
  "browser_handle_dialog",
  "browser_tabs",
  "browser_wait_for",
  "browser_take_screenshot",
  "browser_close",
]);

/** The browser of the agent's own computer: what its screen shows. */
export function isBrowser({ server }: McpRunTool): boolean {
  return (
    server.config.kind === "local" && server.config.command === browserCommand
  );
}

function description(found: McpRunTool, locale: Locale): string {
  const { title } = found.server;
  return [
    translate(locale, "runs:tools.mcpFrom", { server: title }),
    found.tool.description,
  ]
    .filter(Boolean)
    .join(" ");
}

/** Which servers hide behind the search: else the agent thinks it has none. */
function searchSpecs(
  offered: McpRunTool[],
  locale: Locale,
): Record<string, McpSpec> {
  const titles = new Set(offered.map((found) => found.server.title));
  const servers = [...titles].join(", ");
  return {
    [findToolsName]: {
      description: [
        translate(locale, "runs:tools.findTools"),
        translate(locale, "runs:tools.findToolsServers", { servers }),
      ].join(" "),
      inputSchema: jsonSchema({
        type: "object",
        properties: { query: { type: "string" } },
        required: ["query"],
      }),
    },
    [foundToolCaller]: {
      description: translate(locale, "runs:tools.callFoundTool"),
      inputSchema: jsonSchema({
        type: "object",
        properties: {
          name: { type: "string" },
          arguments: { type: "object", additionalProperties: true },
        },
        required: ["name"],
      }),
    },
  };
}

function listed(
  offered: McpRunTool[],
  locale: Locale,
): Record<string, McpSpec> {
  return Object.fromEntries(
    offered.map((found) => [
      found.name,
      {
        description: description(found, locale),
        inputSchema: jsonSchema(found.tool.inputSchema),
      },
    ]),
  );
}

/**
 * The model's tool list for an agent's server tools. The browser is always
 * listed: an agent whose browser hid behind a search said it had no computer.
 */
export function mcpSpecs(
  offered: McpRunTool[],
  locale: Locale,
): Record<string, McpSpec> {
  const browser = offered.filter(
    (found) => isBrowser(found) && coreBrowserTools.has(found.tool.name),
  );
  const others = offered.filter((found) => !isBrowser(found));
  if (others.length <= searchAbove) {
    return listed([...browser, ...others], locale);
  }
  return {
    ...listed(browser, locale),
    ...searchSpecs(others, locale),
  };
}

const queryInput = z.object({ query: z.string().max(500) });

function score(found: McpRunTool, words: string[]): number {
  const name = found.name.toLowerCase();
  const text = found.tool.description.toLowerCase();
  return words.reduce(
    (total, word) =>
      total + (name.includes(word) ? 2 : 0) + (text.includes(word) ? 1 : 0),
    0,
  );
}

/** What `find_tools` answers: the best matches, with their arguments. */
export function findTools(
  offered: McpRunTool[],
  input: unknown,
  locale: Locale,
): string {
  const parsed = queryInput.safeParse(input);
  const words = (parsed.success ? parsed.data.query : "")
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  const matches = offered
    .map((found) => ({ found, points: score(found, words) }))
    .filter((entry) => entry.points > 0)
    .sort((left, right) => right.points - left.points)
    .slice(0, foundLimit);
  if (matches.length === 0) {
    const servers = [...new Set(offered.map((found) => found.server.name))];
    return translate(locale, "runs:model.noToolFound", {
      servers: servers.join(", "),
    });
  }
  return JSON.stringify(
    matches.map(({ found }) => ({
      name: found.name,
      description: description(found, locale),
      inputSchema: found.tool.inputSchema,
    })),
  );
}

type Property = Record<string, unknown>;

const objectSchema = z.object({
  properties: z
    .record(z.string(), z.record(z.string(), z.unknown()))
    .optional(),
  required: z.array(z.string()).optional(),
});

function propertyType(property: Property): z.ZodType {
  try {
    return z.fromJSONSchema(property);
  } catch {
    // A construct zod cannot read: the server still validates the value.
    const text = property.description;
    return typeof text === "string" ? z.unknown().describe(text) : z.unknown();
  }
}

/** A JSON Schema's properties as the zod shape the Claude SDK asks for. */
export function zodShape(schema: unknown): Record<string, z.ZodType> {
  const parsed = objectSchema.safeParse(schema);
  if (!parsed.success) return {};
  const required = new Set(parsed.data.required);
  return Object.fromEntries(
    Object.entries(parsed.data.properties ?? {}).map(([name, property]) => {
      const type = propertyType(property);
      return [name, required.has(name) ? type : type.optional()];
    }),
  );
}
