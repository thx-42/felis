import type { Run, SidebarMember } from "@felis/shared";
import { Markdown } from "./markdown.tsx";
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
}: {
  run: Run;
  member: SidebarMember | undefined;
  retryable: boolean;
  onRetry: Retry;
  continued: boolean;
}) {
  const streaming = run.status === "running";
  const text = useSmoothText(run.text, streaming);
  return (
    <MessageFrame
      member={member}
      run={run}
      at={run.startedAt}
      continued={continued}
      writing={streaming}
    >
      {text.length === 0 ? null : (
        <Markdown text={text} streaming={streaming} className="text-[15.5px]" />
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
