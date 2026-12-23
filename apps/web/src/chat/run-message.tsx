import type { Run, SidebarMember } from "@felis/shared";
import { Bubble } from "./bubble.tsx";
import { Markdown, saidClass } from "./markdown.tsx";
import { MessageFrame } from "./message-frame.tsx";
import { RunNotice } from "./run-notice.tsx";
import { useSmoothText } from "./use-smooth-text.ts";

export type Retry = (runId: string) => Promise<void>;

/** What a run has written so far, before it becomes a message. */
export function RunMessage({
  run,
  member,
  retryable,
  onRetry,
  continued,
  last,
}: {
  run: Run;
  member: SidebarMember | undefined;
  retryable: boolean;
  onRetry: Retry;
  continued: boolean;
  last: boolean;
}) {
  const streaming = run.status === "running";
  const text = useSmoothText(run.text, streaming);
  return (
    <MessageFrame
      member={member}
      run={run}
      at={run.startedAt}
      continued={continued}
      last={last}
      writing={streaming}
    >
      {text.length === 0 ? null : (
        <Bubble place={{ first: !continued, last, mine: false }}>
          <Markdown text={text} streaming={streaming} className={saidClass} />
        </Bubble>
      )}
      <RunNotice
        run={run}
        retryable={retryable}
        onRetry={onRetry}
        agentId={member?.agentId}
      />
    </MessageFrame>
  );
}
