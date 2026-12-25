import type { SidebarMember } from "@felis/shared";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { MessageList } from "./message-list.tsx";

const moka: SidebarMember = {
  id: "a1",
  kind: "agent",
  handle: "moka",
  displayName: "Moka",
};

test("starts a new group after a silence, with its own heading", () => {
  const say = (id: string, minute: string) => ({
    id,
    authorMemberId: "a1",
    bodyMd: `Rapport ${id}.`,
    runId: null,
    card: null,
    mentions: { members: [], files: [], artifacts: [], cards: [], skills: [] },
    createdAt: `2026-12-04T10:${minute}:00.000Z`,
  });
  const html = renderToStaticMarkup(
    <MessageList
      messages={[say("m1", "00"), say("m2", "05"), say("m3", "11")]}
      runs={[]}
      members={[moka]}
      onRetry={async () => undefined}
    />,
  );
  // Five minutes apart stay together; six make a new heading.
  expect(html.split('class="m-nm"')).toHaveLength(3);
});
