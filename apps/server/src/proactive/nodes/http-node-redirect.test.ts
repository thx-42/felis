import { httpNodeSchema } from "@felis/shared";
import { expect, it } from "vitest";
import { createSecretRegistry } from "../../secret-registry.ts";
import { fillTemplate } from "../workflow-graph.ts";
import { runHttpNode } from "./http-node.ts";

it("strips vault-resolved headers on cross-origin redirects", async () => {
  const seenHeaders: Headers[] = [];
  const fetchImpl: typeof fetch = async (input, init) => {
    seenHeaders.push(new Headers(init?.headers));
    const url = typeof input === "string" ? input : input.toString();
    if (url.startsWith("https://origin-a.example.test/")) {
      return new Response(null, {
        status: 302,
        headers: { location: "https://origin-b.example.test/next" },
      });
    }
    return new Response("ok", { status: 200 });
  };
  const secret = "s3cr3t-cross-origin";
  const registry = createSecretRegistry();
  registry.add(secret);
  const node = httpNodeSchema.parse({
    id: "call",
    type: "http",
    config: {
      url: "https://origin-a.example.test/start",
      headers: {
        authorization: "Bearer {{vault:api}}",
        "x-custom": "keep-only-same-origin",
      },
    },
  });
  const outcome = await runHttpNode(
    {
      resolveSecret: (_ws, ref) => (ref === "{{vault:api}}" ? secret : ref),
      mask: (text) => registry.mask(text),
      allowPrivateHosts: false,
      fetch: fetchImpl,
      lookup: async () => [{ address: "93.184.216.34", family: 4 }],
    },
    {
      node,
      workspaceId: "workspace",
      workflowRunId: "run",
      fill: (text) => fillTemplate(text, new Map()),
      values: new Map(),
      parents: [],
      signal: new AbortController().signal,
    },
  );
  expect(outcome.status).toBe("done");
  expect(seenHeaders).toHaveLength(2);
  expect(seenHeaders[0]?.get("authorization")).toBe(`Bearer ${secret}`);
  expect(seenHeaders[1]?.get("authorization")).toBeNull();
  expect(seenHeaders[1]?.get("x-custom")).toBeNull();
  expect(seenHeaders[1]?.get("user-agent")).toBe("felis");
});
