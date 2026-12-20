import { describe, expect, it } from "vitest";
import {
  askedQuestion,
  isPhaticAcknowledgement,
  onlyPhaticUpdates,
} from "./phatic.ts";

describe("phatic acknowledgement filter", () => {
  it("recognizes short French and English acknowledgements and emojis", () => {
    for (const text of [
      "merci",
      "Merci beaucoup !",
      "ok",
      "Okay",
      "pas de soucis",
      "c'est bon",
      "d'accord",
      "oui",
      "nan",
      "thanks!",
      "got it",
      "sounds good",
      "👍",
      "👌🙏",
    ]) {
      expect(isPhaticAcknowledgement(text)).toBe(true);
    }
  });

  it("does not treat substantive messages, numbers, or punctuation as phatic", () => {
    for (const text of [
      "Merci, peux-tu aussi vérifier le déploiement ?",
      "ok lance les tests sur la branche dev",
      "non, garde l'ancienne version du fichier",
      "2",
      "42",
      "#1",
      "?",
      "...",
    ]) {
      expect(isPhaticAcknowledgement(text)).toBe(false);
    }
  });

  it("keeps short yes/ok when it answers an agent question", () => {
    const msgs = [
      {
        id: "m1",
        bodyMd: "Tu veux que je déploie maintenant ?",
        isHuman: false,
      },
      { id: "m2", bodyMd: "oui", isHuman: true },
    ];
    expect(askedQuestion(msgs[0])).toBe(true);
    expect(onlyPhaticUpdates(msgs, "m1")).toBe(false);
  });

  it("ignores trailing acknowledgements after a closed statement", () => {
    const msgs = [
      { id: "m1", bodyMd: "C'est déployé et tout passe.", isHuman: false },
      { id: "m2", bodyMd: "ok merci !", isHuman: true },
    ];
    expect(onlyPhaticUpdates(msgs, "m1")).toBe(true);
  });
});
