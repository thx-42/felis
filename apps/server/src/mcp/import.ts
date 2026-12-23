import { type McpServerConfig, mcpServerConfigSchema } from "@felis/shared";
import { type ParseError, parse } from "jsonc-parser";
import { AppError } from "../errors.ts";
import type { TextKey, TextParams } from "../i18n/i18n.ts";
import { formatVaultRef, secretNameSchema } from "../vault/refs.ts";

export type ImportedSecret = { name: string; value: string };
export type ImportedServer = {
  name: string;
  title: string;
  config: McpServerConfig;
  secrets: ImportedSecret[];
};

const SECRET_WORDS = [
  "key",
  "token",
  "secret",
  "password",
  "passwd",
  "auth",
  "credential",
  "bearer",
  "cookie",
];
/** A value that already cites the vault, alone or as `Bearer {{vault:x}}`. */
const VAULT_REF = /\{\{vault:[^}]*\}\}/;
const EDITOR_VARIABLE = /\$\{(?:input|env):/;

function invalidImport(key: TextKey, params?: TextParams): AppError {
  return new AppError("INVALID_IMPORT", key, { params: params ?? {} });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function readServers(root: unknown): Record<string, unknown> {
  if (!isRecord(root)) throw invalidImport("mcp:errors.unknownFormat");
  const nested = isRecord(root.mcp) ? root.mcp.servers : undefined;
  const servers = [root.mcpServers, root.servers, nested].find(isRecord);
  if (!servers) throw invalidImport("mcp:errors.unknownFormat");
  return servers;
}

function readValues(name: string, raw: unknown): Record<string, string> {
  if (raw === undefined) return {};
  if (!isRecord(raw)) throw invalidImport("mcp:errors.invalidEntry", { name });
  const values: Record<string, string> = {};
  for (const [variable, value] of Object.entries(raw)) {
    if (typeof value !== "string") {
      throw invalidImport("mcp:errors.invalidEntry", { name });
    }
    if (EDITOR_VARIABLE.test(value)) {
      throw invalidImport("mcp:errors.editorVariable", { name, variable });
    }
    values[variable] = value;
  }
  return values;
}

function readArgs(name: string, raw: unknown): string[] {
  if (raw === undefined) return [];
  if (!Array.isArray(raw))
    throw invalidImport("mcp:errors.invalidEntry", { name });
  const values: unknown[] = raw;
  const args: string[] = [];
  for (const value of values) {
    if (typeof value !== "string") {
      throw invalidImport("mcp:errors.invalidEntry", { name });
    }
    if (EDITOR_VARIABLE.test(value)) {
      throw invalidImport("mcp:errors.editorVariable", {
        name,
        variable: "args",
      });
    }
    args.push(value);
  }
  return args;
}

function toConfig(name: string, raw: unknown): McpServerConfig {
  if (!isRecord(raw)) throw invalidImport("mcp:errors.invalidEntry", { name });
  const url =
    typeof raw.url === "string"
      ? raw.url
      : typeof raw.serverUrl === "string"
        ? raw.serverUrl
        : undefined;
  if (url !== undefined && EDITOR_VARIABLE.test(url)) {
    throw invalidImport("mcp:errors.editorVariable", { name, variable: "url" });
  }
  const config =
    url !== undefined
      ? { kind: "remote", url, headers: readValues(name, raw.headers) }
      : typeof raw.command === "string"
        ? {
            kind: "local",
            command: raw.command,
            args: readArgs(name, raw.args),
            env: readValues(name, raw.env),
          }
        : undefined;
  const parsed = mcpServerConfigSchema.safeParse(config);
  if (!parsed.success) throw invalidImport("mcp:errors.invalidEntry", { name });
  return parsed.data;
}

function slug(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9-]/g, "-")
    .replace(/-+/g, "-");
}

export function serverNameBase(key: string): string {
  const slugged = slug(key);
  const prefixed =
    /^[a-z]/.test(slugged) && slugged.length >= 2
      ? slugged
      : slug(`mcp-${slugged}`);
  return prefixed.slice(0, 32);
}

export function uniqueName(base: string, used: Set<string>): string {
  let name = base;
  let index = 2;
  while (used.has(name)) {
    const suffix = `-${index}`;
    name = `${base.slice(0, 32 - suffix.length)}${suffix}`;
    index += 1;
  }
  used.add(name);
  return name;
}

export function isSecretVariable(variable: string): boolean {
  const lower = variable.toLowerCase();
  return SECRET_WORDS.some((word) => lower.includes(word));
}

/**
 * The prefix of a server's own secrets. `_` cannot appear in a server name or a
 * slugged variable, so two servers never share a secret.
 */
export function secretPrefix(serverName: string): string {
  return `mcp-${serverName}_`;
}

/** Two variables may slug alike (`X-A`, `X_A`): the second gets a suffix. */
export function secretNameFor(
  serverName: string,
  variable: string,
  used: Set<string>,
): string {
  const base = `${secretPrefix(serverName)}${slug(variable)}`.slice(0, 64);
  let name = base;
  for (let index = 2; used.has(name); index += 1) {
    const suffix = `-${index}`;
    name = `${base.slice(0, 64 - suffix.length)}${suffix}`;
  }
  used.add(name);
  return name;
}

const FLAG = /^--?([a-z][\w-]*)(?:=(.*))?$/is;

/** `--api-key=x` and `--api-key x`: the value goes to the vault, as in `env`. */
function sealArgs(
  serverName: string,
  args: readonly string[],
  used: Set<string>,
  secrets: ImportedSecret[],
): string[] {
  let waiting: string | undefined;
  const seal = (flag: string, value: string) => {
    if (value === "" || VAULT_REF.test(value)) return value;
    const name = secretNameFor(serverName, flag, used);
    secrets.push({ name, value });
    return formatVaultRef(name);
  };
  return args.map((arg) => {
    const [, flag, value] = FLAG.exec(arg) ?? [];
    const named = waiting;
    waiting = undefined;
    if (flag === undefined) return named ? seal(named, arg) : arg;
    if (!isSecretVariable(flag)) return arg;
    if (value !== undefined) {
      return `${arg.slice(0, arg.indexOf("=") + 1)}${seal(flag, value)}`;
    }
    waiting = flag;
    return arg;
  });
}

/** Replaces every secret found in `config` with a vault reference. */
export function sealSecrets(
  serverName: string,
  input: McpServerConfig,
): { config: McpServerConfig; secrets: ImportedSecret[] } {
  const config = structuredClone(input);
  const values = config.kind === "local" ? config.env : config.headers;
  const secrets: ImportedSecret[] = [];
  const used = new Set<string>();
  for (const [variable, value] of Object.entries(values)) {
    if (!isSecretVariable(variable) || value === "" || VAULT_REF.test(value)) {
      continue;
    }
    const name = secretNameFor(serverName, variable, used);
    if (!secretNameSchema.safeParse(name).success) {
      throw invalidImport("mcp:errors.invalidEntry", { name: serverName });
    }
    values[variable] = formatVaultRef(name);
    secrets.push({ name, value });
  }
  if (config.kind === "local") {
    config.args = sealArgs(serverName, config.args, used, secrets);
  }
  const oauth = config.kind === "remote" ? config.oauth : undefined;
  if (oauth?.clientSecret && !VAULT_REF.test(oauth.clientSecret)) {
    const name = secretNameFor(serverName, "client-secret", used);
    secrets.push({ name, value: oauth.clientSecret });
    oauth.clientSecret = formatVaultRef(name);
  }
  return { config, secrets };
}

function toImported(
  key: string,
  raw: unknown,
  used: Set<string>,
): ImportedServer {
  const name = uniqueName(serverNameBase(key), used);
  const { config, secrets } = sealSecrets(name, toConfig(key, raw));
  return {
    name,
    title: key.slice(0, 80),
    config,
    secrets,
  };
}

/** Reads a pasted MCP configuration; throws AppError("INVALID_IMPORT", ...) with a clear message. */
export function parseMcpImport(
  text: string,
  taken?: ReadonlySet<string>,
): ImportedServer[] {
  const errors: ParseError[] = [];
  const root: unknown = parse(text, errors, { allowTrailingComma: true });
  if (errors.length > 0) throw invalidImport("mcp:errors.invalidJson");
  const servers = readServers(root);
  const entries = Object.entries(servers);
  if (entries.length === 0) throw invalidImport("mcp:errors.noServer");
  const used = new Set<string>(taken ?? []);
  return entries.map(([key, raw]) => toImported(key, raw, used));
}
