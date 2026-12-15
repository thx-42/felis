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
import { useEffect, useRef } from "react";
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

function useWorkspaceEvents(
  workspaceId: string,
  threadId: string,
  cursorRef: { current: ThreadState | undefined },
  loaded: boolean,
  receivedRef: { current: WorkspaceEvent[] },
) {
  const queryClient = useQueryClient();
  useEffect(() => {
    if (!loaded) return;
    const key = threadKey(threadId);
    // A burst of tool and turn events reloads the thread once, not each time.
    let reload: ReturnType<typeof setTimeout> | undefined;
    const reloadSoon = () => {
      if (reload !== undefined) return;
      reload = setTimeout(() => {
        reload = undefined;
        void queryClient.invalidateQueries({ queryKey: key });
      }, reloadDelayMs);
    };
    const after = cursorRef.current?.cursor ?? 0;
    const url = `/api/workspaces/${encoded(workspaceId)}/events?after=${after}`;
    const source = new EventSource(url);
    source.onmessage = (message) => {
      const event = workspaceEventSchema.safeParse(JSON.parse(message.data));
      if (!event.success) return;
      const loading = queryClient.isFetching({ queryKey: key, exact: true });
      if (awaited(event.data, threadId, loading > 0)) {
        receivedRef.current.push(event.data);
      }
      if (event.data.type === "computer.updated") {
        void queryClient.invalidateQueries({ queryKey: ["computer"] });
      }
      if (event.data.type === "goal.changed") {
        void queryClient.invalidateQueries({ queryKey: ["goal"] });
      }
      if (event.data.type === "message.created") {
        void queryClient.invalidateQueries({ queryKey: ["agent-talks"] });
      }
      const current = queryClient.getQueryData<ThreadState>(key);
      if (current === undefined) return;
      const result = applyEvent(current, threadId, event.data);
      if (result.state !== current) {
        queryClient.setQueryData(key, result.state);
      }
      if (result.stale) reloadSoon();
    };
    return () => {
      clearTimeout(reload);
      source.close();
    };
  }, [loaded, workspaceId, threadId, cursorRef, receivedRef, queryClient]);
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

/**
 * Loads a thread and keeps it live through the workspace event stream.
 * Stale events trigger a reload so messages the event only names are fetched.
 */
export function useThread(workspaceId: string, threadId: string) {
  const queryClient = useQueryClient();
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

  const cursorRef = useRef<ThreadState | undefined>(query.data);
  cursorRef.current = query.data;
  useWorkspaceEvents(
    workspaceId,
    threadId,
    cursorRef,
    query.data !== undefined,
    receivedRef,
  );
  useMarkRead(query.data?.messages.at(-1)?.id, threadId);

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

  return {
    state: query.data,
    error: query.error,
    isPending: query.isPending,
    refetch: query.refetch,
    post,
    cancel,
    retry,
    decide,
    ...useQuestion(threadId),
  };
}
