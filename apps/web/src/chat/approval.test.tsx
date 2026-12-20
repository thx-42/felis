import type { ToolCall } from "@felis/shared";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { Approval } from "./approval.tsx";

function call(mode: "first" | "all"): ToolCall {
  const at = "2026-12-20T10:00:00.000Z";
  return {
    id: "c1",
    runId: "r1",
    toolName: "bash",
    summary: "envoyer le bail",
    status: "pending",
    output: null,
    exitCode: null,
    startedAt: at,
    endedAt: null,
    role: {
      mode,
      askerMemberId: "m-jules",
      deciders: ["m-lea", "m-teo"],
      voted: [],
      yes: 1,
    },
  };
}

function html(mode: "first" | "all", selfMemberId: string): string {
  return renderToStaticMarkup(
    <Approval
      call={call(mode)}
      agentName="Minou"
      selfMemberId={selfMemberId}
      onDecide={async () => undefined}
    />,
  );
}

test("the asker sees the ask went to the workspace managers, no buttons", () => {
  const rendered = html("all", "m-jules");
  expect(rendered).toContain(
    "J’ai demandé l’accord de ceux qui gèrent le workspace.",
  );
  expect(rendered).toContain("1 sur 2 ont accepté");
  expect(rendered).not.toContain("<button");
});

test("a decider still answers, without always allowing", () => {
  const rendered = html("first", "m-lea");
  expect(rendered).toContain("Autoriser");
  expect(rendered).toContain("Refuser");
  expect(rendered).not.toContain("Passer en accès complet");
  expect(rendered).not.toContain(
    "J’ai demandé l’accord de ceux qui gèrent le workspace.",
  );
});
