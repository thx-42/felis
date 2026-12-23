import { z } from "zod";

/** A server's name in a workspace, and the prefix of its tools: `<name>__<tool>`. */
export const mcpServerNameSchema = z.string().regex(/^[a-z][a-z0-9-]{1,31}$/);

/** A header or variable value: plain text or `{{vault:name}}` references. */
const configValue = z.string().max(4000);

const valueMap = z.record(
  z.string().regex(/^[A-Za-z_][A-Za-z0-9_-]{0,127}$/),
  configValue,
);

export const mcpRemoteConfigSchema = z.strictObject({
  kind: z.literal("remote"),
  url: z.url({ protocol: /^https?$/ }),
  headers: valueMap.default({}),
  /** OAuth of the MCP protocol; `clientId` when the server refuses dynamic registration. */
  oauth: z
    .strictObject({
      clientId: z.string().min(1).max(500).optional(),
      clientSecret: configValue.optional(),
    })
    .optional(),
});

export const mcpLocalConfigSchema = z.strictObject({
  kind: z.literal("local"),
  command: z.string().min(1).max(200),
  args: z.array(z.string().max(2000)).max(64).default([]),
  env: valueMap.default({}),
});

export const mcpServerConfigSchema = z.discriminatedUnion("kind", [
  mcpRemoteConfigSchema,
  mcpLocalConfigSchema,
]);

export const mcpServerSchema = z.object({
  id: z.string(),
  name: mcpServerNameSchema,
  title: z.string().min(1).max(80),
  config: mcpServerConfigSchema,
});

/**
 * The agents (member ids) given a server as it is added. When present, its
 * tools are also read right away.
 */
const givenTo = z.array(z.string().max(100)).max(200).optional();

export const createMcpServerSchema = z.strictObject({
  name: mcpServerNameSchema,
  title: z.string().trim().min(1).max(80),
  config: mcpServerConfigSchema,
  agents: givenTo,
});

export const importMcpServersSchema = z.strictObject({
  text: z.string().min(1).max(200_000),
  /** The detected servers to keep; all when absent. */
  names: z.array(mcpServerNameSchema).max(200).optional(),
  agents: givenTo,
});

export const previewMcpImportSchema = z.object({
  servers: z.array(
    z.object({
      name: z.string(),
      title: z.string(),
      kind: z.enum(["remote", "local"]),
    }),
  ),
  /** Secrets found in the block, which go to the vault. */
  secrets: z.number().int(),
});

export const mcpServersSchema = z.object({ servers: z.array(mcpServerSchema) });

export const officialNeedsSchema = z.enum([
  "none",
  "oauth",
  "client",
  "token-or-client",
]);

export const officialCategories = [
  "work",
  "dev",
  "business",
  "search",
] as const;
export const officialCategorySchema = z.enum(officialCategories);

/** One installable official server, as the catalog lists it. */
export const officialSchema = z.object({
  id: z.string(),
  title: z.string(),
  category: officialCategorySchema,
  needs: officialNeedsSchema,
  added: z.boolean(),
});

export const officialsSchema = z.object({ officials: z.array(officialSchema) });

export const addOfficialSchema = z.strictObject({
  clientId: z.string().trim().min(1).max(4000).optional(),
  clientSecret: z.string().trim().min(1).max(4000).optional(),
  token: z.string().trim().min(1).max(4000).optional(),
  agents: givenTo,
});

export const registryDraftFieldSchema = z.object({
  key: z.string(),
  required: z.boolean(),
  secret: z.boolean(),
  description: z.string(),
});

/** A server of the registry turned into a ready-to-save configuration draft. */
export const registryDraftSchema = z.object({
  name: mcpServerNameSchema,
  title: z.string(),
  config: mcpServerConfigSchema,
  fields: z.array(registryDraftFieldSchema),
});

/** A tool a server offers, as the agent's settings list it. */
export const mcpToolSchema = z.object({
  name: z.string().min(1).max(128),
  title: z.string().optional(),
  description: z.string().max(4000),
  readOnly: z.boolean(),
  /** JSON Schema of the tool's arguments, as the server gives it. */
  inputSchema: z.record(z.string(), z.unknown()),
});

/** What a human decided for one tool of a server given to an agent. */
export const toolPermissionSchema = z.enum(["allow", "ask", "deny"]);

/**
 * Power zone of an agent: a server given to it. A tool listed in `tools` has the
 * permission written there (`deny` turns it off); the others follow the
 * default: read-only ones run, the rest follow the agent's access.
 */
export const agentMcpSchema = z.strictObject({
  server: mcpServerNameSchema,
  tools: z.record(z.string().min(1).max(128), toolPermissionSchema).optional(),
});

/** One installable server of the official registry, as the catalog shows it. */
export const registryEntrySchema = z.object({
  name: z.string(),
  title: z.string(),
  description: z.string(),
  version: z.string(),
  /** How it installs: a remote URL, or a package run in the agent's computer. */
  install: z.enum(["remote", "npm", "pypi"]),
  publisher: z.string(), // the part of the name before "/"
});

export const registrySearchSchema = z.object({
  entries: z.array(registryEntrySchema),
  syncedAt: z.string().nullable(),
  total: z.number().int(),
});

export type McpRemoteConfig = z.infer<typeof mcpRemoteConfigSchema>;
export type McpLocalConfig = z.infer<typeof mcpLocalConfigSchema>;
export type McpServerConfig = z.infer<typeof mcpServerConfigSchema>;
export type McpServer = z.infer<typeof mcpServerSchema>;
export type CreateMcpServer = z.infer<typeof createMcpServerSchema>;
export type ImportMcpServers = z.infer<typeof importMcpServersSchema>;
export type PreviewMcpImport = z.infer<typeof previewMcpImportSchema>;
export type McpServers = z.infer<typeof mcpServersSchema>;
export type OfficialNeeds = z.infer<typeof officialNeedsSchema>;
export type OfficialCategory = z.infer<typeof officialCategorySchema>;
export type Official = z.infer<typeof officialSchema>;
export type Officials = z.infer<typeof officialsSchema>;
export type AddOfficial = z.infer<typeof addOfficialSchema>;
export type RegistryDraftField = z.infer<typeof registryDraftFieldSchema>;
export type RegistryDraft = z.infer<typeof registryDraftSchema>;
export type McpTool = z.infer<typeof mcpToolSchema>;
export type AgentMcp = z.infer<typeof agentMcpSchema>;
export type RegistryEntry = z.infer<typeof registryEntrySchema>;
export type RegistrySearch = z.infer<typeof registrySearchSchema>;
export type ToolPermission = z.infer<typeof toolPermissionSchema>;

/** The tool that calls, by name, one found with `find_tools`. */
export const foundToolCaller = "call_found_tool";

/** Our own tools have no `__`: it marks a server's tool, `<server>__<tool>`. */
export function isMcpToolName(name: string): boolean {
  return name.includes("__") || name === foundToolCaller;
}
