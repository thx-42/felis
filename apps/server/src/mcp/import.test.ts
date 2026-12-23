import { expect, test } from "vitest";
import { AppError } from "../errors.ts";
import { parseMcpImport } from "./import.ts";

function importError(text: string): AppError {
  try {
    parseMcpImport(text);
  } catch (error) {
    if (!(error instanceof AppError)) throw error;
    return error;
  }
  throw new Error("expected an import error");
}

test("imports a Claude Desktop local server and moves its token to the vault", () => {
  const server = parseMcpImport(`{
    "mcpServers": {
      "github": {
        "command": "npx",
        "args": ["-y", "@modelcontextprotocol/server-github"],
        "env": {
          "GITHUB_PERSONAL_ACCESS_TOKEN": "ghp_x",
          "DEBUG": "1"
        }
      }
    }
  }`)[0];

  expect(server).toEqual({
    name: "github",
    title: "github",
    config: {
      kind: "local",
      command: "npx",
      args: ["-y", "@modelcontextprotocol/server-github"],
      env: {
        GITHUB_PERSONAL_ACCESS_TOKEN:
          "{{vault:mcp-github_github-personal-access-token}}",
        DEBUG: "1",
      },
    },
    secrets: [
      {
        name: "mcp-github_github-personal-access-token",
        value: "ghp_x",
      },
    ],
  });
});

test("imports VS Code JSONC and keeps a Bearer header whole", () => {
  const server = parseMcpImport(`{
    // VS Code puts comments in its configuration.
    "servers": {
      "Linear": {
        "type": "http",
        "url": "https://mcp.linear.app/mcp",
        "headers": {
          "Authorization": "Bearer lin_1",
        },
      },
    },
  }`)[0];

  expect(server).toEqual({
    name: "linear",
    title: "Linear",
    config: {
      kind: "remote",
      url: "https://mcp.linear.app/mcp",
      headers: {
        Authorization: "{{vault:mcp-linear_authorization}}",
      },
    },
    secrets: [{ name: "mcp-linear_authorization", value: "Bearer lin_1" }],
  });
});

test("leaves a non-secret variable in plain text", () => {
  const server = parseMcpImport(`{
    "mcp": { "servers": { "local": {
      "command": "node",
      "env": { "DEBUG": "1" }
    } } }
  }`)[0];

  expect(server?.config).toEqual({
    kind: "local",
    command: "node",
    args: [],
    env: { DEBUG: "1" },
  });
  expect(server?.secrets).toEqual([]);
});

test("keeps an existing vault reference and adds no secret", () => {
  const server = parseMcpImport(`{
    "servers": { "svc": {
      "url": "https://example.com/mcp",
      "headers": { "X-Api-Key": "{{vault:existing}}" }
    } }
  }`)[0];

  expect(server?.config).toEqual({
    kind: "remote",
    url: "https://example.com/mcp",
    headers: { "X-Api-Key": "{{vault:existing}}" },
  });
  expect(server?.secrets).toEqual([]);
});

test("suffixes a name already taken in the workspace", () => {
  const server = parseMcpImport(
    `{ "mcpServers": { "github": { "command": "npx" } } }`,
    new Set(["github"]),
  )[0];

  expect(server?.name).toBe("github-2");
});

test("rejects invalid, unknown and editor-variable blocks without leaking values", () => {
  const blocks = [
    `{"mcpServers": {"github": {"env": {"TOKEN": "ghp_x"}}, "linear": {"headers": {"Authorization": "lin_1"}}`,
    `{"serversList": {"github": {"env": {"TOKEN": "ghp_x", "OTHER": "lin_1"}}}}`,
    `{"mcpServers": {"github": {"command": "npx", "env": {"INPUT_TOKEN": "\${input:token}", "TOKEN": "ghp_x", "OTHER": "lin_1"}}}}`,
  ];

  for (const block of blocks) {
    const error = importError(block);
    expect(error.code).toBe("INVALID_IMPORT");
    expect(error.message).not.toContain("ghp_x");
    expect(error.message).not.toContain("lin_1");
  }
});

test("two variables that slug alike get two secrets", () => {
  const [server] = parseMcpImport(
    JSON.stringify({
      mcpServers: {
        api: {
          url: "https://x.test/mcp",
          headers: { "X-Api-Key": "a", X_Api_Key: "b" },
        },
      },
    }),
  );
  expect(server?.secrets.map((secret) => secret.name)).toEqual([
    "mcp-api_x-api-key",
    "mcp-api_x-api-key-2",
  ]);
});

test("keeps a header that already cites the vault around other text", () => {
  const [server] = parseMcpImport(
    '{"mcpServers":{"git":{"url":"https://example.test/mcp","headers":{"Authorization":"Bearer {{vault:git}}"}}}}',
  );
  expect(server?.config).toMatchObject({
    headers: { Authorization: "Bearer {{vault:git}}" },
  });
  expect(server?.secrets).toEqual([]);
});

test("moves a secret given as an argument to the vault, like one in env", () => {
  const server = parseMcpImport(
    JSON.stringify({
      mcpServers: {
        db: {
          command: "npx",
          args: [
            "-y",
            "db-mcp",
            "--api-key",
            "sk-1",
            "--token=t=2",
            "--port=8",
          ],
        },
      },
    }),
  )[0];
  expect(server?.config).toMatchObject({
    args: [
      "-y",
      "db-mcp",
      "--api-key",
      "{{vault:mcp-db_api-key}}",
      "--token={{vault:mcp-db_token}}",
      "--port=8",
    ],
  });
  expect(server?.secrets).toEqual([
    { name: "mcp-db_api-key", value: "sk-1" },
    { name: "mcp-db_token", value: "t=2" },
  ]);
});
