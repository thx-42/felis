import type {
  OAuthClientInformationMixed,
  OAuthTokens,
} from "@modelcontextprotocol/client";
import {
  OAuthClientInformationSchema,
  OAuthTokensSchema,
} from "@modelcontextprotocol/core";
import type { z } from "zod";
import { AppError } from "../errors.ts";
import type { SecretRegistry } from "../secret-registry.ts";
import { formatVaultRef } from "../vault/refs.ts";
import type { createVault } from "../vault/vault.ts";
import { secretPrefix } from "./import.ts";

export type OAuthStoreDeps = {
  vault: ReturnType<typeof createVault>;
  registry: SecretRegistry;
};

type Kind = "oauth-client" | "oauth-tokens";

const issuer = "issuer";

/** `issuer` binds stored credentials to the server that gave them. */
function withIssuer<T extends object>(
  schema: z.ZodType<T>,
  raw: unknown,
): T & { issuer?: string } {
  const parsed = schema.parse(raw);
  const kept =
    typeof raw === "object" && raw !== null && issuer in raw
      ? raw.issuer
      : undefined;
  return typeof kept === "string" ? { ...parsed, issuer: kept } : parsed;
}

/**
 * What OAuth gives felis for one server of a workspace: its client
 * registration and its tokens, kept in the vault.
 */
export function oauthStore(
  deps: OAuthStoreDeps,
  workspaceId: string,
  serverName: string,
) {
  const name = (kind: Kind) => `${secretPrefix(serverName)}${kind}`;
  function read(kind: Kind): unknown {
    try {
      return JSON.parse(
        deps.vault.resolve(workspaceId, formatVaultRef(name(kind))),
      );
    } catch (error) {
      if (error instanceof AppError && error.code === "SECRET_NOT_FOUND") {
        return undefined;
      }
      throw error;
    }
  }
  function write(kind: Kind, value: object): void {
    deps.vault.set(workspaceId, name(kind), JSON.stringify(value));
  }
  function mask(...values: (string | undefined)[]): void {
    for (const value of values) if (value) deps.registry.add(value);
  }
  return {
    client(): OAuthClientInformationMixed | undefined {
      const raw = read("oauth-client");
      if (raw === undefined) return undefined;
      const client = withIssuer(OAuthClientInformationSchema, raw);
      // Read again after a restart, the secret alone must stay masked too.
      mask(client.client_secret);
      return client;
    },
    saveClient(client: OAuthClientInformationMixed): void {
      write("oauth-client", client);
      mask(client.client_secret);
    },
    tokens(): OAuthTokens | undefined {
      const raw = read("oauth-tokens");
      if (raw === undefined) return undefined;
      const tokens = withIssuer(OAuthTokensSchema, raw);
      mask(tokens.access_token, tokens.refresh_token);
      return tokens;
    },
    saveTokens(tokens: OAuthTokens): void {
      write("oauth-tokens", tokens);
      mask(tokens.access_token, tokens.refresh_token);
    },
    forget(kind: "client" | "tokens"): void {
      deps.vault.remove(workspaceId, name(`oauth-${kind}`));
    },
  };
}
