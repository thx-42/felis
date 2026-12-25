import { expect, test } from "vitest";
import { toolView } from "./tool-view.ts";

test("names an MCP tool and the service that provides it", () => {
  expect(
    toolView({
      toolName: "gmail__search_threads",
      summary: "",
      source: { server: "gmail", title: "Gmail" },
    }),
  ).toEqual({
    name: "Search threads",
    provider: { server: "gmail", title: "Gmail" },
  });
});

test("a command goes by what the agent says it does, not by its text", () => {
  const bash = { toolName: "bash", summary: "pnpm install" };
  expect(toolView(bash)).toEqual({ name: "Terminal" });
  const told = { ...bash, input: { description: "Installe les dépendances" } };
  expect(toolView(told)).toEqual({ name: "Installe les dépendances" });
});

test("gives a skill a readable name", () => {
  expect(toolView({ toolName: "use_skill", summary: "compte-rendu" })).toEqual({
    name: "le savoir-faire Compte rendu",
  });
});

test("a memory call reads as one sentence with the memory", () => {
  const view = toolView({
    toolName: "forget_memory",
    summary: "Teo habite à Lyon.",
    input: { id: "x" },
  });
  expect(view.sentence).toBe(true);
  expect(view.name).toContain("Teo habite à Lyon.");
});
