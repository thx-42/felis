// @vitest-environment happy-dom
import { afterEach, expect, test } from "vitest";
import { glowWhenShown } from "./glow.ts";

afterEach(() => {
  document.body.innerHTML = "";
});

test("lights the useful button once the opened page shows it", async () => {
  glowWhenShown("workspace.computers");
  const button = document.createElement("button");
  button.dataset.glow = "computers";
  document.body.append(button);
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(button.classList.contains("glow")).toBe(true);
});

test("lights a button already on screen, and only that place's", () => {
  document.body.innerHTML =
    '<button data-glow="providers"></button><button data-glow="machines"></button>';
  glowWhenShown("account.machines");
  const [providers, machines] = document.querySelectorAll("button");
  expect(providers?.classList.contains("glow")).toBe(false);
  expect(machines?.classList.contains("glow")).toBe(true);
});
