import { expect, test } from "vitest";
import { askText } from "./use-create-artifact.ts";

test("opens a request with what is asked for", () => {
  expect(askText("design", "Une affiche")).toBe(
    "Crée un design :\n\nUne affiche",
  );
});

test("does not double the opening of a request copied from an earlier one", () => {
  expect(askText("design", "Crée un design :\n\nUne affiche")).toBe(
    "Crée un design :\n\nUne affiche",
  );
  expect(askText("app", "Crée un design :\n\nUn quiz")).toBe(
    "Crée une application :\n\nUn quiz",
  );
});
