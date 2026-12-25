import { workflowNodeSchema } from "@felis/shared";
import { expect, test } from "vitest";
import { i18n } from "../i18n/i18n.ts";
import { isTriggerNode } from "./phrase-text.ts";
import { stepWords } from "./step-words.ts";

const say = (type: string, config: object, label?: string) => {
  const node = workflowNodeSchema.parse({ id: "step", type, config, label });
  if (isTriggerNode(node)) throw new Error("not a step");
  return stepWords(node, i18n.getFixedT("fr", "workflows"), {
    agent: "cookie",
    me: "teo",
    personName: (handle) => (handle === "lea" ? "Léa" : `@${handle}`),
    roomName: (id) => (id === "r1" ? "infra" : undefined),
  });
};

test("a request says its site, never its address", () => {
  const url = "https://api.open-meteo.com/v1/forecast?latitude={{ a.b }}";
  expect(say("http", { url })).toBe("consulte open-meteo.com");
  expect(say("http", { url, method: "POST" })).toBe(
    "envoie des données à open-meteo.com",
  );
});

test("an agent's instructions stay out of the sentence", () => {
  const config = { input: "", instructions: "Tu reçois la réponse JSON" };
  expect(say("agent", { ...config, agent: "cookie" })).toBe(
    "analyse le résultat",
  );
  expect(say("agent", { ...config, agent: "lea" })).toBe(
    "demande son avis à Léa",
  );
});

test("a message says who gets it, and the reader is « te »", () => {
  const to = (destination: object) =>
    say("message", { agent: "cookie", text: "{{ a.reply }}", destination });
  expect(to({ kind: "dm", human: "teo" })).toBe("t’écrit en privé");
  expect(to({ kind: "dm", human: "lea" })).toBe("écrit à Léa en privé");
  expect(to({ kind: "room", roomId: "r1" })).toBe("écrit dans #infra");
});

test("a step's own name comes first", () => {
  expect(say("bash", { computer: "cookie", script: "ls" }, "Relève")).toBe(
    "Relève",
  );
});
