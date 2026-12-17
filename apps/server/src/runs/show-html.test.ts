import { randomAppearance } from "@felis/shared";
import { expect, test } from "vitest";
import { plainCard } from "./card-build.ts";
import { htmlRefused } from "./show-html.ts";
import { correctableCards } from "./step-results.ts";

const appearance = randomAppearance();

test("a show_html page with felis.send and the CDN shows as a card", () => {
  const html = [
    '<script src="https://cdn.jsdelivr.net/npm/chart.js@4.4.1"></script>',
    "<button id=go>Go</button>",
    "<script>document.getElementById('go').onclick = () => felis.send({ ok: true });</script>",
  ].join("\n");
  expect(htmlRefused({ html }, "fr")).toBeUndefined();
  expect(plainCard("show_html", { html }, appearance)).toMatchObject({
    kind: "html",
    html,
  });
});

test("a show_html script with a syntax error goes back to the model", () => {
  const html = "<p>Hi</p><script>const data = [1, 2,; felis.send(</script>";
  expect(plainCard("show_html", { html }, appearance)).toBeUndefined();
  expect(correctableCards.has("show_html")).toBe(true);
  const refusal = htmlRefused({ html }, "en") ?? "";
  expect(refusal).toContain("show_html");
  expect(refusal).toContain("<script> 1");
});

test("a show_html schema error explains which field failed", () => {
  const refusal =
    htmlRefused({ html: "<p>Hi</p>", summary: "a".repeat(300) }, "en") ?? "";
  expect(refusal).toContain("show_html");
  expect(refusal).toContain("summary");
});
