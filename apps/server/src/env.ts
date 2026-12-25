import { isIPv6 } from "node:net";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defaultLocale, relayUrlSchema } from "@felis/shared";
import { z } from "zod";
import { AppError } from "./errors.ts";
import { type TextKey, translate } from "./i18n/i18n.ts";
import { decodeKey } from "./key-file.ts";

const hostAndPort = /^(\[[0-9a-f:.%\w-]+\]|[a-z0-9_][a-z0-9_.-]*):([0-9]+)$/i;
const listenSchema = z
  .string()
  .default("127.0.0.1:8787")
  .transform((value) => {
    const [, host, port] = hostAndPort.exec(value) ?? [];
    const hostname = host?.startsWith("[") ? host.slice(1, -1) : host;
    return {
      host:
        host?.startsWith("[") && !isIPv6(hostname ?? "") ? undefined : hostname,
      port: Number(port),
    };
  })
  .pipe(
    z.object({
      host: z.string(),
      port: z.number().int().min(1).max(65535),
    }),
  );

const defaultDataDir = fileURLToPath(new URL("../../../data", import.meta.url));

const originSchema = z
  .url({ protocol: /^https?$/ })
  .default("http://localhost:8787")
  .transform((value) => new URL(value))
  .refine((url) => url.href === `${url.origin}/`)
  .transform((url) => url.origin);

const vaultKeySchema = z
  .string()
  .transform((value, context) => {
    const key = decodeKey(value);
    if (key) return key;
    context.addIssue({ code: "custom", message: "invalid key" });
    return z.NEVER;
  })
  .optional();

export type TrustProxy =
  | { kind: "none" }
  | { kind: "cloudflare" }
  | { kind: "x-forwarded-for"; hops: number };

const trustProxySchema = z
  .string()
  .default("none")
  .transform((value, context): TrustProxy => {
    if (value === "none" || value === "cloudflare") return { kind: value };
    const hops = /^x-forwarded-for:([1-9])$/.exec(value)?.[1];
    if (hops) return { kind: "x-forwarded-for", hops: Number(hops) };
    context.addIssue({ code: "custom", message: "invalid proxy trust" });
    return z.NEVER;
  });

/** A JSON array of strings: the command and its arguments. */
const codexCommandSchema = z
  .string()
  .optional()
  .transform((value, context) => {
    if (value === undefined) return undefined;
    const parsed = z
      .array(z.string().min(1))
      .min(1)
      .safeParse(
        (() => {
          try {
            return JSON.parse(value);
          } catch {
            return undefined;
          }
        })(),
      );
    if (parsed.success) return parsed.data;
    context.addIssue({ code: "custom", message: "invalid command" });
    return z.NEVER;
  });

const registryUrlSchema = z
  .string()
  .default("https://registry.modelcontextprotocol.io")
  .transform((value, context) => {
    if (value === "") return undefined;
    if (!z.url({ protocol: /^https?$/ }).safeParse(value).success) {
      context.addIssue({ code: "custom", message: "invalid registry url" });
      return z.NEVER;
    }
    return value.replace(/\/+$/, "");
  });

const releasesUrlSchema = z
  .union([z.literal(""), z.url({ protocol: /^https?$/ })])
  .default("https://api.github.com/repos/thx-42/felis/releases/latest")
  .transform((value) => (value === "" ? undefined : value));

/** Empty: this felis knows no relay, and only one set by hand is used. */
const defaultRelaySchema = z
  .union([z.literal(""), relayUrlSchema])
  .default("wss://relay.sputnk.net")
  .transform((value) => (value === "" ? null : value));

/** A host name under which each preview gets its own label (D-170). */
const previewDomainSchema = z
  .string()
  .regex(/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*$/)
  .optional();

const envSchema = z
  .object({
    FELIS_LISTEN: listenSchema,
    FELIS_DATA_DIR: z.string().min(1).default(defaultDataDir),
    FELIS_ORIGIN: originSchema,
    FELIS_VAULT_KEY: vaultKeySchema,
    FELIS_TRUST_PROXY: trustProxySchema,
    FELIS_WEB_DIR: z.string().min(1).optional(),
    FELIS_NODE_BUNDLE: z.string().min(1).default("/app/felis-node.mjs"),
    FELIS_SPAWNER_TOKEN_FILE: z.string().min(1).optional(),
    FELIS_SETUP_TOKEN_FILE: z.string().min(1).optional(),
    FELIS_HOST_LINK_FILE: z.string().min(1).optional(),
    FELIS_CODEX_COMMAND: codexCommandSchema,
    FELIS_MCP_REGISTRY_URL: registryUrlSchema,
    /** Set in our images; a felis run from its sources has no version. */
    FELIS_VERSION: z.string().min(1).default("dev"),
    FELIS_RELEASES_URL: releasesUrlSchema,
    FELIS_RELAY_URL: defaultRelaySchema,
    FELIS_UPDATED_BY: z.enum(["docker", "app"]).default("docker"),
    FELIS_PREVIEW_DOMAIN: previewDomainSchema,
    FELIS_PREVIEW_PORT: z.coerce.number().int().min(1).max(65_535).optional(),
  })
  .transform((env) => ({
    listen: env.FELIS_LISTEN,
    dataDir: resolve(env.FELIS_DATA_DIR),
    origin: env.FELIS_ORIGIN,
    vaultKey: env.FELIS_VAULT_KEY,
    trustProxy: env.FELIS_TRUST_PROXY,
    webDir: env.FELIS_WEB_DIR ? resolve(env.FELIS_WEB_DIR) : undefined,
    /** The single-file spawner installed on SSH machines. */
    nodeBundle: resolve(env.FELIS_NODE_BUNDLE),
    /** Shared with the spawner; without it, agents get no computer. */
    spawnerTokenFile: env.FELIS_SPAWNER_TOKEN_FILE,
    /** The Mac app reads the setup token here to install its own instance (D-201). */
    setupTokenFile: env.FELIS_SETUP_TOKEN_FILE,
    /** Where the Mac app keeps the link of the Mac this server runs on (D-289). */
    hostLinkFile: env.FELIS_HOST_LINK_FILE,
    /** For tests only: another app-server than Codex. */
    codexCommand: env.FELIS_CODEX_COMMAND,
    /** The official MCP registry; undefined disables the daily sync. */
    mcpRegistryUrl: env.FELIS_MCP_REGISTRY_URL,
    version: env.FELIS_VERSION,
    /** Where the latest release is read; undefined: never looked for (D-237). */
    releasesUrl: env.FELIS_RELEASES_URL,
    /** How phones reach an instance with no https address (D-417). */
    relayUrl: env.FELIS_RELAY_URL,
    /** Who replaces felis: its spawner, or the Mac app that runs it. */
    updatedBy: env.FELIS_UPDATED_BY,
    /** Projects' previews; undefined: `localhost` for a local origin, else none. */
    previewDomain: env.FELIS_PREVIEW_DOMAIN,
    /** Previews' port when felis's own is another server's (dev: Vite). */
    previewPort: env.FELIS_PREVIEW_PORT,
  }));

export type Env = z.infer<typeof envSchema>;

const help: Record<string, TextKey> = {
  FELIS_CODEX_COMMAND: "common:env.FELIS_CODEX_COMMAND",
  FELIS_LISTEN: "common:env.FELIS_LISTEN",
  FELIS_DATA_DIR: "common:env.FELIS_DATA_DIR",
  FELIS_ORIGIN: "common:env.FELIS_ORIGIN",
  FELIS_VAULT_KEY: "common:env.FELIS_VAULT_KEY",
  FELIS_TRUST_PROXY: "common:env.FELIS_TRUST_PROXY",
  FELIS_WEB_DIR: "common:env.FELIS_WEB_DIR",
  FELIS_NODE_BUNDLE: "common:env.FELIS_NODE_BUNDLE",
  FELIS_SPAWNER_TOKEN_FILE: "common:env.FELIS_SPAWNER_TOKEN_FILE",
  FELIS_SETUP_TOKEN_FILE: "common:env.FELIS_SETUP_TOKEN_FILE",
  FELIS_HOST_LINK_FILE: "common:env.FELIS_HOST_LINK_FILE",
  FELIS_MCP_REGISTRY_URL: "common:env.FELIS_MCP_REGISTRY_URL",
  FELIS_UPDATED_BY: "common:env.FELIS_UPDATED_BY",
  FELIS_RELAY_URL: "common:env.FELIS_RELAY_URL",
  FELIS_RELEASES_URL: "common:env.FELIS_RELEASES_URL",
  FELIS_PREVIEW_DOMAIN: "common:env.FELIS_PREVIEW_DOMAIN",
  FELIS_PREVIEW_PORT: "common:env.FELIS_PREVIEW_PORT",
};

/** Startup errors are read by the operator, in the default language. */
function envDetails(names: Iterable<string>): string {
  return [...names]
    .map((name) =>
      translate(defaultLocale, "common:errors.envVariable", {
        name,
        help: translate(defaultLocale, help[name] ?? "common:env.unknown"),
      }),
    )
    .join(" ");
}

export function parseEnv(source: Record<string, string | undefined>): Env {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const names = new Set(
      result.error.issues.map((issue) => String(issue.path[0])),
    );
    throw new AppError("INVALID_ENV", "common:errors.invalidEnv", {
      params: { details: envDetails(names) },
    });
  }
  return result.data;
}
