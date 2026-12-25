import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";
import { QuotaBar, quotaLabel, resetText } from "./quota-bar.tsx";

const window = (minutes: number) => ({
  usedPercent: 88,
  windowMinutes: minutes,
  resetsAt: null,
});

test("names the windows as the mockup does", () => {
  expect(quotaLabel(window(300))).toBe("Session 5 h");
  expect(quotaLabel(window(10_080))).toBe("Semaine");
});

test("says when a window resets, relative to today", () => {
  const now = new Date(2026, 11, 4, 12, 0);
  expect(resetText(new Date(2026, 11, 4, 17, 0).toISOString(), now)).toBe(
    "Réinitialisation aujourd’hui à 17:00",
  );
  expect(resetText(new Date(2026, 11, 5, 9, 0).toISOString(), now)).toBe(
    "Réinitialisation demain à 09:00",
  );
  expect(resetText(new Date(2026, 11, 7, 9, 0).toISOString(), now)).toBe(
    "Réinitialisation lundi à 09:00",
  );
});

test("a nearly spent window turns to the warning colour", () => {
  const html = renderToStaticMarkup(<QuotaBar window={window(300)} />);
  expect(html).toContain("88 %");
  expect(html).toContain("m-gau m-hi");
});

test("names the plan as the mockup does", async () => {
  const { planLabel } = await import("./provider-row-parts.tsx");
  expect(planLabel("chatgpt", "plus")).toBe("Connecté · ChatGPT Plus");
  expect(planLabel("claude", null)).toBe("Connecté");
});
