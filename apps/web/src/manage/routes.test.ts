import { isRedirect } from "@tanstack/react-router";
import { beforeEach, expect, test } from "vitest";
import { queryClient } from "../lib/query-client.ts";
import { meSearchSchema } from "../settings/settings-sections.ts";
import { toWorkspaceSettings } from "./routes.tsx";

beforeEach(() => {
  queryClient.setQueryData(["me"], { workspaces: [{ id: "maison" }] });
});

const leadsTo = async (search: string) => {
  const given = Object.fromEntries(new URLSearchParams(search));
  try {
    await toWorkspaceSettings(given, search);
  } catch (error) {
    if (isRedirect(error)) return error.options.href;
    throw error;
  }
  return undefined;
};

test("older links open the pages which moved to the workspace's settings", async () => {
  expect(await leadsTo("?section=computers")).toBe(
    "/w/maison/settings?section=computers",
  );
  // One's own space keeps its sensors, providers and MCP servers here.
  expect(await leadsTo("?section=sensors")).toBeUndefined();
  expect(await leadsTo("?section=mcp&result=expired")).toBeUndefined();
  expect(await leadsTo("")).toBeUndefined();
});

test("the search keeps how an authorization ended", () => {
  const search = { section: "mcp", result: "connected", server: "notes" };
  expect(meSearchSchema.parse(search)).toEqual(search);
});
