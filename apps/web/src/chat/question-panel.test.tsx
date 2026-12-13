import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { Composer } from "./composer.tsx";
import { replyBody } from "./reply-body.ts";

// The composer reads the skills for `$` through the query client.
function render(node: ReactNode): string {
  return renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      {node}
    </QueryClientProvider>,
  );
}

test("sends the ticked answers and the free reply together", () => {
  expect(replyBody(["Voyages", "Agenda"], " Et mes factures. ")).toBe(
    "Voyages, Agenda\n\nEt mes factures.",
  );
  expect(replyBody([], "Autre chose")).toBe("Autre chose");
  expect(replyBody(["Agenda"], "  ")).toBe("Agenda");
});

test("offers the answers on the input, which stays free", () => {
  const html = render(
    <Composer
      label="Écrire à Moka"
      choices={{
        kind: "choices",
        question: "À quoi t’aider ?",
        options: ["Agenda"],
        multiple: true,
      }}
      onSend={async () => undefined}
    />,
  );
  expect(html).toContain('type="checkbox"');
  expect(html).toContain("Ou réponds avec tes mots…");
});

test("a question can be passed, unless it must be answered", () => {
  const card = {
    kind: "choices" as const,
    question: "Thé ?",
    options: ["Oui"],
    multiple: false,
  };
  const send = async () => undefined;
  const open = render(
    <Composer
      label="Écrire à Moka"
      choices={card}
      onSend={send}
      onSkip={send}
    />,
  );
  expect(open).toContain('aria-label="Passer la question"');
  const required = render(
    <Composer label="Écrire à Moka" choices={card} onSend={send} />,
  );
  expect(required).not.toContain("Passer la question");
});
