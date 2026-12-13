import { describe, expect, it } from "vitest";
import { agentDraft, draftOf, responderOf } from "./responder-picker.tsx";

describe("who answers", () => {
  it("an agent has nothing to set and is always whole", () => {
    expect(responderOf(agentDraft)).toEqual({ kind: "agent" });
  });

  it("a provider without its model yet cannot be sent", () => {
    expect(
      responderOf({ kind: "model", provider: "claude", model: "" }),
    ).toBeUndefined();
  });

  it("keeps the provider, the model and the effort of a session", () => {
    const saved = {
      kind: "model",
      provider: "claude",
      model: "claude-opus-5-5",
      effort: "high",
    } as const;
    expect(draftOf(saved)).toEqual(saved);
    expect(responderOf(draftOf(saved))).toEqual(saved);
  });

  it("leaves the effort out when none is chosen", () => {
    const sent = responderOf({
      kind: "model",
      provider: "opencode-go",
      model: "deepseek-v4.1-flash",
    });
    expect(sent).toEqual({
      kind: "model",
      provider: "opencode-go",
      model: "deepseek-v4.1-flash",
    });
    expect(sent && "effort" in sent).toBe(false);
  });
});
