import type { SidebarMember } from "@felis/shared";
import { agentAppearanceSchema } from "@felis/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { MembersList } from "./members-list.tsx";

const members: SidebarMember[] = [
  { id: "h1", kind: "human", handle: "teo", displayName: "Teo" },
  {
    id: "a1",
    kind: "agent",
    handle: "mimi",
    displayName: "Mimi",
    appearance: agentAppearanceSchema.parse({ hue: 40, pattern: "stripes" }),
    description: "Une assistante",
  },
];

function List({
  members,
  client = new QueryClient(),
}: {
  members: SidebarMember[];
  client?: QueryClient;
}) {
  return (
    <QueryClientProvider client={client}>
      <MembersList members={members} workspaceId="w1" />
    </QueryClientProvider>
  );
}

test("groups humans before agents and marks agents", () => {
  const html = renderToStaticMarkup(<List members={members} />);
  expect(html.indexOf("Humains")).toBeLessThan(html.indexOf("Teo"));
  expect(html.indexOf("Teo")).toBeLessThan(html.indexOf("Agents"));
  expect(html.indexOf("Agents")).toBeLessThan(html.indexOf("Mimi"));
  expect(html).toContain("Agents");
  expect(html).not.toContain("HUMAIN");
});

test("says when there is no member", () => {
  const html = renderToStaticMarkup(<List members={[]} />);
  expect(html).toContain("Aucun membre");
});

test("shows each status under the name, with its dot on the photo", () => {
  const client = new QueryClient();
  client.setQueryData(["presence", "statuses", "w1"], {
    statuses: { h1: "dnd", a1: "computing" },
  });
  const html = renderToStaticMarkup(<List members={members} client={client} />);
  expect(html).toContain('data-status="dnd"');
  expect(html.indexOf("Mimi")).toBeLessThan(html.indexOf("Calcule"));
});
