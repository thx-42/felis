import type {
  McpServerConfig,
  OfficialCategory,
  OfficialNeeds,
} from "@felis/shared";
import { AppError } from "../errors.ts";
import { catalog } from "./catalog.ts";
import type { NewMcpServer } from "./store.ts";

export type OfficialInput = {
  clientId?: string | undefined;
  clientSecret?: string | undefined;
  token?: string | undefined;
};

export type Official = {
  id: string;
  title: string;
  category: OfficialCategory;
  needs: OfficialNeeds;
  /** The servers this entry installs, in order. */
  servers: readonly { name: string; title: string; url?: string }[];
};

export const officials: readonly Official[] = catalog;

export function findOfficial(id: string): Official | undefined {
  return officials.find((official) => official.id === id);
}

function missing(title: string): AppError {
  return new AppError("MCP_OFFICIAL_INPUT", "mcp:errors.officialInput", {
    params: { name: title },
  });
}

function remote(
  url: string,
  rest: { headers?: Record<string, string>; oauth?: object },
): McpServerConfig {
  return { kind: "remote", url, headers: {}, ...rest };
}

export const browserCommand = "felis-browser-mcp";

/** The one local entry: the browser server shipped in the computer image. */
const browserConfig: McpServerConfig = {
  kind: "local",
  command: browserCommand,
  args: [],
  env: {},
};

function client(official: Official, input: OfficialInput) {
  const { clientId, clientSecret } = input;
  if (!clientId || !clientSecret) throw missing(official.title);
  return { oauth: { clientId, clientSecret } };
}

function access(official: Official, input: OfficialInput) {
  if (official.needs === "none") return {};
  if (official.needs === "oauth") return { oauth: {} };
  if (official.needs === "token-or-client" && input.token) {
    return { headers: { Authorization: `Bearer ${input.token}` } };
  }
  return client(official, input);
}

/** The servers installed by one catalog entry; missing inputs are a 400. */
export function officialServers(
  id: string,
  input: OfficialInput,
): NewMcpServer[] {
  const official = findOfficial(id);
  if (!official) throw new AppError("NOT_FOUND", "api:errors.notFound");
  return official.servers.map(({ name, title, url }) => ({
    name,
    title,
    config:
      url === undefined ? browserConfig : remote(url, access(official, input)),
  }));
}
