import {
  type HandoverOutcome,
  type Mentions,
  messageSchema,
  runStartedSchema,
  type ThreadState,
  type ToolDecision,
  type WorkspaceEvent,
  workspaceEventSchema,
  z,
} from "@felis/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { leaveIfSignedOut } from "../auth/leave-if-signed-out.ts";
import { api } from "../lib/api.ts";
import type { SendOptions } from "./send-flow.tsx";
import { threadQuery } from "./thread-query.ts";
import { applyEvent, awaited, catchUp } from "./thread-reducer.ts";

const okSchema = z.object({ ok: z.literal(true) });

/** How long a reload waits for the rest of a burst of events. */
const reloadDelayMs = 150;

const threadKey = (threadId: string) => threadQuery(threadId).queryKey;

function encoded(value: string): string {
  return encodeURIComponent(value);
}

function parseEvent(raw: string): WorkspaceEvent | undefined {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return undefined;
  }
  const event = workspaceEventSchema.safeParse(parsed);
  return event.success ? event.data : undefined;
}

function useWorkspaceEvents(
  workspaceId: string,
  threadId: string,
  cursorRef: { current: ThreadState | undefined },
  loaded: boolean,
  receivedRef: { current: WorkspaceEvent[] },
) {
  const queryClient = useQueryClient();
  const threadIdRef = useRef(threadId);
  threadIdRef.current = threadId;
  useEffect(() => {
    if (!loaded) return;
    const timers = new Map<string, ReturnType<typeof setTimeout>>();
    const invalidateSoon = (name: string, queryKey: readonly unknown[]) => {
      if (timers.has(name)) return;
      timers.set(
        name,
        setTimeout(() => {
          timers.delete(name);
          void queryClient.invalidateQueries({ queryKey });
        }, reloadDelayMs),
      );
    };
    const after = cursorRef.current?.cursor ?? 0;
    const url = `/api/workspaces/${encoded(workspaceId)}/events?after=${after}`;
    const source = new EventSource(url);
    let hadError = false;
    source.onopen = () => {
      if (!hadError) return;
      hadError = false;
      const activeId = threadIdRef.current;
      invalidateSoon(`thread:${activeId}`, threadKey(activeId));
    };
    source.onerror = () => {
      hadError = true;
      if (source.readyState === EventSource.CLOSED) {
        void leaveIfSignedOut();
      }
    };
    source.onmessage = (message) => {
      const data = parseEvent(message.data);
      if (data === undefined) return;
      const activeId = threadIdRef.current;
      const key = threadKey(activeId);
      const loading = queryClient.isFetching({ queryKey: key, exact: true });
      if (awaited(data, activeId, loading > 0)) receivedRef.current.push(data);
      if (data.type === "computer.updated")
        invalidateSoon("computer", ["computer"]);
      if (data.type === "goal.changed") invalidateSoon("goal", ["goal"]);
      if (data.type === "message.created")
        invalidateSoon("talks", ["agent-talks"]);
      const current = queryClient.getQueryData<ThreadState>(key);
      if (current === undefined) return;
      const result = applyEvent(current, activeId, data);
      if (result.state !== current) queryClient.setQueryData(key, result.state);
      if (result.stale) invalidateSoon(`thread:${activeId}`, key);
    };
    return () => {
      for (const timer of timers.values()) clearTimeout(timer);
      timers.clear();
      source.close();
    };
  }, [loaded, workspaceId, cursorRef, receivedRef, queryClient]);
}

function useMarkRead(lastMessageId: string | undefined, threadId: string) {
  const lastReadRef = useRef<string | undefined>(undefined);
  const queryClient = useQueryClient();
  useEffect(() => {
    if (lastMessageId === undefined || lastReadRef.current === lastMessageId) {
      return;
    }
    lastReadRef.current = lastMessageId;
    api(`/api/threads/${encoded(threadId)}/read`, okSchema, {
      body: { messageId: lastMessageId },
    })
      .then(() =>
        Promise.all(
          ["dms", "sidebar", "room-unread"].map((name) =>
            queryClient.invalidateQueries({ queryKey: [name] }),
          ),
        ),
      )
      .catch(() => {
        // A failed marker is retried on the next message or reload.
        lastReadRef.current = undefined;
      });
  }, [lastMessageId, threadId, queryClient]);
}

/** What a human answers a waiting agent with a button, not a message. */
function useQuestion(threadId: string) {
  const queryClient = useQueryClient();
  async function send(path: string, body: object): Promise<void> {
    await api(`/api/threads/${encoded(threadId)}/${path}`, okSchema, { body });
    await queryClient.invalidateQueries({ queryKey: threadKey(threadId) });
  }
  return {
    /** Passes the open question; the agent is told (D-046). */
    skip: () => send("skip-question", {}),
    /** Says how a hand-over went (D-102). */
    handover: (outcome: HandoverOutcome) => send("handover", { outcome }),
  };
}

export function useThreadActions(threadId: string) {
  const queryClient = useQueryClient();

  async function post(
    bodyMd: string,
    mentions?: Mentions,
    options: SendOptions = {},
  ): Promise<void> {
    await api(`/api/threads/${encoded(threadId)}/messages`, messageSchema, {
      body: { bodyMd, ...(mentions && { mentions }), ...options },
    });
    await queryClient.invalidateQueries({ queryKey: threadKey(threadId) });
  }

  async function decide(
    toolCallId: string,
    decision: ToolDecision["decision"],
  ): Promise<void> {
    await api(`/api/tool-calls/${encoded(toolCallId)}/decision`, okSchema, {
      body: { decision },
    });
    await queryClient.invalidateQueries({ queryKey: threadKey(threadId) });
  }

  async function cancel(runId: string): Promise<void> {
    await api(`/api/runs/${encoded(runId)}/cancel`, okSchema, { body: {} });
  }

  async function retry(runId: string): Promise<void> {
    await api(`/api/runs/${encoded(runId)}/retry`, runStartedSchema, {
      body: {},
    });
    await queryClient.invalidateQueries({ queryKey: threadKey(threadId) });
  }

  return { post, cancel, retry, decide };
}

/**
 * Loads a thread and keeps it live through the workspace event stream.
 * Stale events trigger a reload so messages the event only names are fetched.
 */
export function useThread(workspaceId: string, threadId: string) {
  const receivedRef = useRef<WorkspaceEvent[]>([]);
  const query = useQuery({
    queryKey: threadKey(threadId),
    queryFn: async () => {
      const snapshot = await threadQuery(threadId).queryFn();
      receivedRef.current = receivedRef.current.filter(
        (event) => event.seq > snapshot.cursor,
      );
      return catchUp(snapshot, threadId, receivedRef.current);
    },
  });

  const [readyWorkspace, setReadyWorkspace] = useState<string | undefined>(
    undefined,
  );
  useEffect(() => {
    if (query.data !== undefined) setReadyWorkspace(workspaceId);
  }, [query.data, workspaceId]);
  const cursorRef = useRef<ThreadState | undefined>(query.data);
  cursorRef.current = query.data;
  useWorkspaceEvents(
    workspaceId,
    threadId,
    cursorRef,
    query.data !== undefined || readyWorkspace === workspaceId,
    receivedRef,
  );
  useMarkRead(query.data?.messages.at(-1)?.id, threadId);

  return {
    state: query.data,
    error: query.error,
    isPending: query.isPending,
    refetch: query.refetch,
    ...useThreadActions(threadId),
    ...useQuestion(threadId),
  };
}
