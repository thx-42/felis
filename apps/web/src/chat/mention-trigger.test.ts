import type { Upload } from "@felis/shared";
import { expect, test } from "vitest";
import {
  applyToken,
  findTrigger,
  localCommand,
  newThreadCommand,
  sessionCommand,
} from "./mention-trigger.ts";
import { mentionsOf } from "./use-draft.ts";

test("the word under the caret opens the menu, a command only at the start", () => {
  expect(findTrigger("Salut @mo", 9)).toEqual({
    char: "@",
    query: "mo",
    start: 6,
  });
  expect(findTrigger("vois #lis", 9)).toMatchObject({
    char: "#",
    query: "lis",
  });
  expect(findTrigger("/pl", 3)).toMatchObject({ char: "/", query: "pl" });
  expect(findTrigger("puis /plan", 10)).toBeUndefined();
  expect(findTrigger("mail@site", 9)).toBeUndefined();
});

test("the choice replaces the typed word and puts the caret after it", () => {
  const text = "Salut @mo, ça va";
  const trigger = findTrigger(text, 9);
  if (!trigger) throw new Error("trigger expected");
  expect(applyToken(text, trigger, 9, "@moka")).toEqual({
    text: "Salut @moka , ça va",
    caret: 12,
  });
});

test("only mentions still written are sent, with the attachments", () => {
  const attached = [{ id: "f1", name: "liste.csv" } as Upload];
  const mentions = mentionsOf(
    "@moka lis #plan.pdf et #Suivi des loyers",
    [
      { kind: "member", id: "m1", token: "@moka" },
      { kind: "member", id: "m2", token: "@pixel" },
      { kind: "file", id: "f2", token: "#plan.pdf" },
      { kind: "artifact", id: "a1", token: "#Suivi des loyers" },
      { kind: "artifact", id: "a2", token: "#Maquette accueil" },
      { kind: "skill", id: "courses", token: "$courses" },
    ],
    attached,
  );
  expect(mentions).toEqual({
    members: ["m1"],
    files: ["f1", "f2"],
    artifacts: ["a1"],
    cards: [],
    skills: [],
  });
});

test("/usage et /stats seuls restent dans felis", () => {
  expect(localCommand(" /usage ")).toBe("usage");
  expect(localCommand("/stats")).toBe("stats");
  expect(localCommand("/plan range le garage")).toBeUndefined();
});

test("reads /new and the name that follows", () => {
  expect(newThreadCommand("/new ")).toEqual({ title: undefined });
  expect(newThreadCommand("/new Voyage au\nJapon")).toEqual({
    title: "Voyage au Japon",
  });
  expect(newThreadCommand("/newsletter")).toBeUndefined();
  expect(newThreadCommand("voir /new")).toBeUndefined();
});

test("reads the commands that move between sessions", () => {
  expect(newThreadCommand("/clear")).toEqual({ title: undefined });
  expect(sessionCommand("/session kyoto")).toEqual({
    name: "sessions",
    arg: "kyoto",
  });
  expect(sessionCommand("/summary")).toEqual({ name: "summary", arg: "" });
  expect(sessionCommand("/rename")).toEqual({ name: "rename", arg: "" });
});

test("a name completed into another no longer mentions the first", () => {
  const picks = [
    { kind: "member" as const, id: "max", token: "@max" },
    { kind: "note" as const, id: "Plan", token: "#Plan" },
    { kind: "note" as const, id: "Plan B", token: "#Plan B" },
  ];
  expect(mentionsOf("@maxime bonjour", picks, []).members).toEqual([]);
  expect(mentionsOf("@max_2", picks, []).members).toEqual([]);
  expect(mentionsOf("(@max), @max !", picks, []).members).toEqual(["max"]);
  expect(mentionsOf("@maxさん", picks, []).members).toEqual(["max"]);
  expect(mentionsOf("lis #Plan B", picks, []).notes).toEqual(["Plan B"]);
  expect(mentionsOf("lis #Plan puis #Plan B.", picks, []).notes).toEqual([
    "Plan",
    "Plan B",
  ]);
});
