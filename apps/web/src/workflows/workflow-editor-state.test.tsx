// @vitest-environment happy-dom
import type { WorkflowDetail, WorkflowGraph } from "@felis/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { useWorkflowDraft } from "./workflow-editor-state.ts";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const emptyGraph: WorkflowGraph = {
  nodes: [],
  edges: [],
  comments: [],
  groups: [],
  drawings: [],
};

const detail = (updatedAt: string, graph = emptyGraph): WorkflowDetail => ({
  id: "wf-1",
  name: "Daily",
  description: "",
  active: true,
  updatedAt,
  graph,
});

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

function DraftHarness({
  workflow,
  onApi,
}: {
  workflow: WorkflowDetail;
  onApi: (api: ReturnType<typeof useWorkflowDraft>) => void;
}) {
  onApi(useWorkflowDraft("ws-1", workflow.id, workflow));
  return null;
}

test("after a 409 refetch, saving again keeps the draft's original baseUpdatedAt", async () => {
  const sentBodies: Array<{ baseUpdatedAt?: string }> = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_input: string, init?: RequestInit) => {
      if (init?.method === "PUT" && typeof init.body === "string") {
        sentBodies.push(JSON.parse(init.body) as { baseUpdatedAt?: string });
        return new Response(
          JSON.stringify({ code: "CONFLICT", message: "stale" }),
          { status: 409, headers: { "content-type": "application/json" } },
        );
      }
      return new Response(JSON.stringify(detail("2026-12-15T10:05:00.000Z")), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }),
  );

  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  let api: ReturnType<typeof useWorkflowDraft> | undefined;

  const renderWith = async (workflow: WorkflowDetail) => {
    await act(async () => {
      root.render(
        createElement(
          QueryClientProvider,
          { client },
          createElement(DraftHarness, {
            workflow,
            onApi: (next) => {
              api = next;
            },
          }),
        ),
      );
    });
  };

  await renderWith(detail("2026-12-15T10:00:00.000Z"));
  await act(async () => {
    api?.changeGraph({
      ...emptyGraph,
      comments: [{ id: "c1", text: "draft", position: { x: 0, y: 0 } }],
    });
  });
  await act(async () => {
    api?.saveDraft();
  });
  // Changed by someone else: refused again, their graph is not replaced.
  const theirs: WorkflowGraph = {
    ...emptyGraph,
    comments: [{ id: "c2", text: "theirs", position: { x: 0, y: 0 } }],
  };
  await renderWith(detail("2026-12-15T10:05:00.000Z", theirs));
  await act(async () => {
    api?.saveDraft();
  });
  // Only switched on or off: the graph edited is still the last one.
  await renderWith(detail("2026-12-15T10:06:00.000Z"));
  await act(async () => {
    api?.saveDraft();
  });

  expect(sentBodies.map((entry) => entry.baseUpdatedAt)).toEqual([
    "2026-12-15T10:00:00.000Z",
    "2026-12-15T10:00:00.000Z",
    "2026-12-15T10:06:00.000Z",
  ]);
  await act(async () => root.unmount());
});
