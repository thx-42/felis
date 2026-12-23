import { Pix } from "../kit/bits.tsx";
import { cn } from "../lib/cn.ts";
import { Face } from "../shell/faces.tsx";
import { AgentLink, isOpen } from "./agent-link.tsx";
import type { DmEntry } from "./dm-list.ts";
import { PreviewTime } from "./preview-time.tsx";
import { UnreadDot } from "./unread-dot.tsx";

/** One agent in a list: its face, its last words, when, and whether it is unread. */
export function AgentRow({
  entry,
  threadId,
  tour,
  size,
  onOpen,
}: {
  entry: DmEntry;
  threadId?: string | undefined;
  tour?: string | undefined;
  size?: number;
  onOpen?: () => void;
}) {
  const { agent, dm } = entry;
  const main = dm?.threads[0];
  return (
    <AgentLink
      entry={entry}
      threadId={threadId}
      tour={tour}
      {...(onOpen && { onOpen })}
      className={cn(
        "m-row",
        isOpen(entry, threadId) && "m-on",
        dm?.muted && "opacity-60",
      )}
    >
      <Face who={agent} size={size} />
      <span className="m-tx">
        <b>
          {agent.name}
          <PreviewTime at={main?.previewAt} />
        </b>
        <p>{main?.preview || agent.title || `@${agent.handle}`}</p>
      </span>
      {agent.busy ? <Pix /> : null}
      <UnreadDot count={dm?.muted ? 0 : (dm?.unread ?? 0)} />
    </AgentLink>
  );
}
