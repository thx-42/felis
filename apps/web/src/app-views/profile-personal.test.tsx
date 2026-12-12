import type { SidebarMember } from "@felis/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { MentionButton, MentionsProvider } from "../chat/mentions.tsx";
import { OwnerLine } from "./profile-personal.tsx";

const teo: SidebarMember = {
  id: "h1",
  kind: "human",
  handle: "teo",
  displayName: "Teo",
  avatarUrl: "/teo.png",
};
const mimi: SidebarMember = {
  id: "a1",
  kind: "agent",
  handle: "mimi",
  displayName: "Mimi",
  personal: true,
  owner: { handle: "teo", name: "Teo", memberId: "h1" },
};

const line = (owner: SidebarMember | undefined) =>
  renderToStaticMarkup(
    <OwnerLine member={mimi} owner={owner} onOwner={() => {}} />,
  );

test("names the owner with their photo, as a button to their profile", () => {
  const html = line(teo);
  expect(html).toMatch(/Agent de <button.*src="\/teo\.png".*@teo<\/button>/);
});

test("an owner who is not in the workspace is only named", () => {
  const html = line(undefined);
  expect(html).toContain("@teo");
  expect(html).not.toMatch(/<button|<img/);
});

test("a mention in a message shows the face of who it names", () => {
  const html = renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <MentionsProvider value={{ members: [teo, mimi], workspaceId: "w1" }}>
        <MentionButton handle="teo" />
        <MentionButton handle="mimi" />
      </MentionsProvider>
    </QueryClientProvider>,
  );
  expect(html).toContain('src="/teo.png"');
  expect(html).toMatch(/<svg class="cat".*@mimi/);
});
