import type { AgentTalk } from "@felis/shared";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { TalkInfo } from "./talk-info.tsx";

const talk: AgentTalk = {
  threadId: "t1",
  agents: [
    { memberId: "a1", handle: "archi" },
    { memberId: "a2", handle: "pixel" },
  ],
  lastMessage: null,
  exchanges: 3,
  maxExchanges: 10,
};

test("shows how far the exchange went, nothing to stop when nothing runs", () => {
  const html = renderToStaticMarkup(
    <TalkInfo
      talk={talk}
      state={undefined}
      onStop={() => undefined}
      error={null}
    />,
  );
  expect(html).toContain("3/10");
  expect(html).toMatch(/<button[^>]*disabled/);
});
