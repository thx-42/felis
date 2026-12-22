// @vitest-environment happy-dom
import type { ThreadState } from "@felis/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { useThread } from "./use-thread.ts";

// The auth client keeps the fetch it was created with: it cannot be stubbed.
vi.mock("../auth/client.ts", () => ({
  authClient: { getSession: async () => ({ data: null, error: null }) },
}));

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

class FakeEventSource {
  static instances: FakeEventSource[] = [];
  static readonly CLOSED = 2;
  readonly url: string;
  readyState = 1;
  closed = false;
  onmessage: ((event: MessageEvent<string>) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  onopen: ((event: Event) => void) | null = null;

  constructor(url: string) {
    this.url = url;
    FakeEventSource.instances.push(this);
  }

  close() {
    this.closed = true;
    this.readyState = FakeEventSource.CLOSED;
  }
}

const snapshot = (): ThreadState => ({
  selfMemberId: "m-1",
  origin: null,
  cursor: 10,
  messages: [],
  runs: [],
  toolCalls: [],
});

afterEach(() => {
  FakeEventSource.instances = [];
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

function ThreadHarness({ threadId }: { threadId: string }) {
  useThread("ws-1", threadId);
  return null;
}

test("malformed SSE JSON does not throw and switching threads keeps the workspace stream open", async () => {
  vi.stubGlobal("EventSource", FakeEventSource);
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => {
      return new Response(JSON.stringify(snapshot()), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }),
  );

  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);

  const render = async (threadId: string) => {
    await act(async () => {
      root.render(
        createElement(
          QueryClientProvider,
          { client },
          createElement(ThreadHarness, { threadId }),
        ),
      );
    });
  };

  await render("t-1");
  await vi.waitFor(() => {
    expect(FakeEventSource.instances).toHaveLength(1);
  });
  const stream = FakeEventSource.instances[0];
  expect(() =>
    stream?.onmessage?.(new MessageEvent("message", { data: "{bad-json" })),
  ).not.toThrow();

  await render("t-2");
  await vi.waitFor(() => {
    expect(client.getQueryData(["thread", "t-2"])).toBeDefined();
  });
  expect(FakeEventSource.instances).toHaveLength(1);
  expect(stream?.closed).toBe(false);

  await act(async () => root.unmount());
  expect(stream?.closed).toBe(true);
});

test("a stream refused because the session ran out leads to the login", async () => {
  vi.stubGlobal("EventSource", FakeEventSource);
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => {
      return new Response(JSON.stringify(snapshot()), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }),
  );
  const assign = vi
    .spyOn(window.location, "assign")
    .mockImplementation(() => {});
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  await act(async () => {
    root.render(
      createElement(
        QueryClientProvider,
        { client },
        createElement(ThreadHarness, { threadId: "t-1" }),
      ),
    );
  });
  await vi.waitFor(() => expect(FakeEventSource.instances).toHaveLength(1));

  const [source] = FakeEventSource.instances;
  source?.close();
  source?.onerror?.(new Event("error"));

  await vi.waitFor(() =>
    expect(assign).toHaveBeenCalledWith(
      expect.stringMatching(/^\/login\?redirect=/),
    ),
  );
  act(() => root.unmount());
  assign.mockRestore();
});
