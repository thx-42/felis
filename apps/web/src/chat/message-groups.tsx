import { dayOf } from "./day-mark.tsx";
import { MessageFrame } from "./message-frame.tsx";
import type { Action, ThreadItem } from "./tool-items.tsx";
import { ToolGroup } from "./tool-line.tsx";

type Group = {
  key: string;
  author: string | undefined;
  items: ThreadItem[];
  /** Set when the day changed since the group above. */
  day?: number;
};

/** Past this silence, the same author gets a new heading and its time. */
const groupGapMs = 5 * 60_000;

function sameGroup(last: Group, item: ThreadItem): boolean {
  if (item.author === undefined || last.author !== item.author) return false;
  const previous = last.items.at(-1);
  if (previous === undefined) return false;
  const gap =
    Date.parse(item.time ?? item.at) - Date.parse(previous.time ?? previous.at);
  // A missing time (a run not started yet) never splits.
  return !(gap > groupGapMs);
}

/** Actions done one after the other read as one line, opened to see each. */
function folded(items: readonly ThreadItem[]): ThreadItem[] {
  const out: ThreadItem[] = [];
  let actions: Action[] = [];
  let held: ThreadItem[] = [];
  function release(): void {
    const [first] = held;
    const list = actions;
    if (first === undefined || held.length < 2) out.push(...held);
    else
      out.push({
        ...first,
        render: (continued, last) => (
          <MessageFrame
            member={list[0]?.member}
            run={list[0]?.run}
            at={first.at}
            continued={continued}
            last={last}
          >
            <ToolGroup actions={list} />
          </MessageFrame>
        ),
      });
    actions = [];
    held = [];
  }
  for (const item of items) {
    if (item.action === undefined) {
      release();
      out.push(item);
      continue;
    }
    actions.push(item.action);
    held.push(item);
  }
  release();
  return out;
}

/** Messages of one author written close together sit in the same group. */
export function byAuthor(items: readonly ThreadItem[]): Group[] {
  const groups: Group[] = [];
  let day: number | undefined;
  for (const item of items) {
    const last = groups.at(-1);
    if (last !== undefined && sameGroup(last, item)) {
      last.items.push(item);
      continue;
    }
    const on = dayOf(item.time ?? item.at);
    groups.push({
      key: item.key,
      author: item.author,
      items: [item],
      ...(on !== undefined && on !== day ? { day: on } : {}),
    });
    day = on ?? day;
  }
  return groups.map((group) => ({ ...group, items: folded(group.items) }));
}
