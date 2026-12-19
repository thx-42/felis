import type { Run, SidebarMember } from "@felis/shared";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { MessageList } from "./message-list.tsx";

function run(patch: Partial<Run>): Run {
  return {
    id: "r1",
    agentMemberId: "a1",
    status: "interrupted",
    model: "demo",
    error: null,
    usage: null,
    startedAt: "2026-12-04T10:00:00.000Z",
    text: "",
    ...patch,
  };
}

const partial = {
  id: "m1",
  authorMemberId: "a1",
  bodyMd: "Je commence",
  runId: "r1",
  card: null,
  mentions: { members: [], files: [], artifacts: [], cards: [], skills: [] },
  createdAt: "2026-12-04T10:00:01.000Z",
};

function render(runs: Run[]) {
  return renderToStaticMarkup(
    <MessageList
      messages={[partial]}
      runs={runs}
      members={[]}
      onRetry={async () => undefined}
    />,
  );
}

test("offers another turn under a partial interrupted answer", () => {
  const html = render([run({})]);
  expect(html).toContain("Je commence");
  expect(html).toContain("interrompue par un redémarrage");
  expect(html).toContain("Relancer un tour");
});

test("stops offering it once a later run exists", () => {
  const html = render([run({}), run({ id: "r2", status: "done" })]);
  expect(html).not.toContain("Relancer un tour");
});

test("says once, under its last message, why a turn stopped", () => {
  const html = renderToStaticMarkup(
    <MessageList
      messages={[
        partial,
        {
          ...partial,
          id: "m2",
          bodyMd: "Puis la suite",
          createdAt: "2026-12-04T10:00:02.000Z",
        },
      ]}
      runs={[run({ status: "error", error: "Le fournisseur s'est tu." })]}
      members={[]}
      onRetry={async () => undefined}
    />,
  );
  expect(html.split("Le fournisseur s&#x27;est tu.")).toHaveLength(2);
  expect(html.indexOf("Puis la suite")).toBeLessThan(
    html.indexOf("Le fournisseur"),
  );
});

test("keeps only the question in the message, not its answers", () => {
  const card = {
    kind: "choices" as const,
    question: "Quel pelage ?",
    options: ["Turquoise"],
    multiple: false,
  };
  const html = renderToStaticMarkup(
    <MessageList
      messages={[{ ...partial, card }]}
      runs={[]}
      members={[]}
      onRetry={async () => undefined}
    />,
  );
  expect(html).toContain("Quel pelage ?");
  expect(html).not.toContain("Turquoise");
});

test("writes the text in progress under what the run already posted", () => {
  const html = render([run({ status: "running", text: "Et maintenant" })]);
  expect(html.indexOf("Je commence")).toBeLessThan(
    html.indexOf("Et maintenant"),
  );
});

test("heads an agent’s actions with its name, apart from the human", () => {
  const asked = {
    ...partial,
    id: "m0",
    authorMemberId: "h1",
    runId: null,
    createdAt: "2026-12-04T10:00:00.000Z",
  };
  const call = {
    id: "c1",
    runId: "r1",
    toolName: "bash" as const,
    summary: "ls -la",
    status: "done" as const,
    output: "",
    exitCode: 0,
    startedAt: "2026-12-04T10:00:00.500Z",
    endedAt: null,
  };
  const moka = {
    id: "a1",
    kind: "agent" as const,
    displayName: "Moka",
    handle: "moka",
  };
  const html = renderToStaticMarkup(
    <MessageList
      messages={[{ ...asked, bodyMd: "Liste mes fichiers" }, partial]}
      runs={[run({ status: "done" })]}
      toolCalls={[call]}
      members={[moka as SidebarMember]}
      onRetry={async () => undefined}
    />,
  );
  const name = html.indexOf("Moka");
  expect(name).toBeGreaterThan(html.indexOf("Liste mes fichiers"));
  expect(name).toBeLessThan(html.indexOf("ls -la"));
  // One heading for the whole turn: its message follows without another.
  expect(html.split("AGENT").length).toBe(2);
});

test("shows a sub-agent’s actions inside its delegation’s line", () => {
  const call = {
    runId: "r1",
    status: "done" as const,
    output: "Rapport",
    exitCode: null,
    startedAt: "2026-12-04T10:00:02.000Z",
    endedAt: "2026-12-04T10:00:03.000Z",
  };
  const html = renderToStaticMarkup(
    <MessageList
      messages={[]}
      runs={[run({ status: "done" })]}
      members={[]}
      onRetry={async () => undefined}
      toolCalls={[
        {
          ...call,
          id: "t1",
          toolName: "delegate_task",
          summary: "Corrige le test",
          input: { provider: "chatgpt", task: "Corrige le test" },
          source: { server: "chatgpt", title: "chatgpt" },
        },
        {
          ...call,
          id: "t2",
          parentId: "t1",
          toolName: "edit_file",
          summary: "a.ts",
        },
      ]}
    />,
  );
  expect(html).toContain("Délègue à Codex");
  // One line at the top level, the sub-agent's nested in it.
  expect(html.match(/<details/g)).toHaveLength(2);
  expect(html.indexOf("Modification de fichier")).toBeLessThan(
    html.lastIndexOf("</details>"),
  );
  expect(html.indexOf("Modification de fichier")).toBeLessThan(
    html.indexOf("Rapport"),
  );
});
