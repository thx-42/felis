import { describe, expect, it } from "vitest";
import { activityText } from "./activity-line.tsx";

describe("activityText", () => {
  it("says nothing without an active agent", () => {
    expect(activityText([])).toBe("");
  });

  it("distinguishes thinking from writing for a single agent", () => {
    expect(activityText([{ name: "Minou", doing: null }])).toBe(
      "Minou est en train de réfléchir…",
    );
    expect(activityText([{ name: "Minou", doing: "writing" }])).toBe(
      "Minou est en train d’écrire…",
    );
  });

  it("summarizes three or more active agents", () => {
    expect(
      activityText([
        { name: "Minou", doing: "writing" },
        { name: "Pixel", doing: null },
        { name: "Câlin", doing: "writing" },
      ]),
    ).toBe("Minou, Pixel et 1 autre sont actifs…");
    expect(
      activityText([
        { name: "Minou", doing: "writing" },
        { name: "Pixel", doing: null },
        { name: "Câlin", doing: "writing" },
        { name: "Tigrou", doing: "writing" },
      ]),
    ).toBe("Minou, Pixel et 2 autres sont actifs…");
  });

  it("lists several agents in a compact sentence", () => {
    expect(
      activityText([
        { name: "Minou", doing: "writing" },
        { name: "Pixel", doing: null },
      ]),
    ).toBe("Minou est en train d’écrire · Pixel est en train de réfléchir…");
  });

  it("says an agent waits for a free computer", () => {
    expect(
      activityText([
        { name: "Minou", doing: "bash", waitingForComputer: true },
      ]),
    ).toBe("Minou attend qu’un ordinateur se libère…");
  });

  it("names the tool being used", () => {
    const one = (doing: string) => activityText([{ name: "Minou", doing }]);
    expect(one("bash")).toBe("Minou est en train de lancer une commande…");
    expect(one("gmail__search_threads")).toBe(
      "Minou est en train d’utiliser Gmail · Search threads…",
    );
    expect(one("show_ui")).toBe(
      "Minou est en train de peaufiner une interface…",
    );
    expect(one("use_skill")).toBe(
      "Minou est en train de consulter un savoir-faire…",
    );
  });
});
