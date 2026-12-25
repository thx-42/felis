import type { ToolCall } from "@felis/shared";
import { humanize } from "./tool-view.ts";

function shown(value: unknown): string {
  return typeof value === "string" ? value : JSON.stringify(value);
}

const block =
  "max-h-40 overflow-auto rounded-[10px] border border-line bg-bg px-[13px] py-2 font-mono text-[13px] whitespace-pre-wrap break-words";

/**
 * What a call was given: a command as it will run, otherwise one line per
 * argument. A human who approves a call reads it here in full.
 */
export function ToolArguments({
  call,
}: {
  call: Pick<ToolCall, "toolName" | "summary" | "input">;
}) {
  if (call.toolName === "bash") {
    return <pre className={block}>$ {call.summary}</pre>;
  }
  if (call.toolName === "python" || call.toolName === "delegate_task") {
    return <pre className={block}>{call.summary}</pre>;
  }
  const entries = Object.entries(call.input ?? {});
  if (entries.length === 0) {
    return call.summary ? <pre className={block}>{call.summary}</pre> : null;
  }
  return (
    <dl
      className={`${block} grid grid-cols-[auto_1fr] gap-x-[13px] gap-y-[5px]`}
    >
      {entries.map(([key, value]) => (
        <div key={key} className="contents">
          <dt className="text-ink-3">{humanize(key)}</dt>
          <dd className="min-w-0">{shown(value)}</dd>
        </div>
      ))}
    </dl>
  );
}
