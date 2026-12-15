// Labels and entry tokens for the preview relay (D-170).
import { describe, expect, it } from "vitest";
import { createPreviewAccess, type PreviewTarget } from "./preview-access.ts";

const START = Date.parse("2026-12-08T10:00:00.000Z");
const MINUTE = 60 * 1000;
const HOUR = 60 * MINUTE;
const TARGET: PreviewTarget = {
  userId: "usr_7f3c1a9e",
  workspaceId: "ws_2b8d",
  projectId: "prj_9ac4",
  machineId: "mch_1",
  port: 5173,
};

function setup() {
  let current = START;
  const access = createPreviewAccess({ now: () => current });
  const advance = (ms: number) => {
    current += ms;
  };
  return { access, advance };
}

describe("preview access", () => {
  it("opens a label, enters once and reads the target back", () => {
    const { access } = setup();
    const { label, enterToken } = access.open(TARGET);

    expect(label).toMatch(/^[a-z2-7]{26}$/);
    const secret = access.enter(label, enterToken);
    expect(secret).toBeDefined();
    expect(access.targetOf(label, secret ?? "")).toEqual(TARGET);
    expect(access.enter(label, enterToken)).toBeUndefined();
  });

  it("only honours an entry token for a minute", () => {
    const { access, advance } = setup();
    const { label, enterToken } = access.open(TARGET);

    advance(MINUTE + 1000);
    expect(access.enter(label, enterToken)).toBeUndefined();
  });

  it("refuses a wrong or differently sized cookie secret", () => {
    const { access } = setup();
    const { label, enterToken } = access.open(TARGET);
    const secret = access.enter(label, enterToken) ?? "";

    expect(access.targetOf(label, "not-the-secret")).toBeUndefined();
    expect(access.targetOf(label, `${secret}x`)).toBeUndefined();
    expect(access.targetOf(label, "A".repeat(secret.length))).toBeUndefined();
  });

  it("forgets a label after twelve hours", () => {
    const { access, advance } = setup();
    const { label, enterToken } = access.open(TARGET);
    const secret = access.enter(label, enterToken) ?? "";

    expect(access.targetOf(label, secret)).toEqual(TARGET);
    advance(12 * HOUR + 1000);
    expect(access.targetOf(label, secret)).toBeUndefined();
  });

  it("reuses the label of one project and port, and not of another port", () => {
    const { access } = setup();
    const first = access.open(TARGET);
    const second = access.open(TARGET);

    expect(second.label).toBe(first.label);
    expect(second.enterToken).not.toBe(first.enterToken);
    expect(access.open({ ...TARGET, port: 3000 }).label).not.toBe(first.label);
  });

  it("stops honouring a target as soon as it is no longer allowed", () => {
    let allowed = true;
    const access = createPreviewAccess({ allowed: () => allowed });
    const opened = access.open(TARGET);
    const secret = access.enter(opened.label, opened.enterToken) ?? "";
    expect(access.targetOf(opened.label, secret)).toEqual(TARGET);

    allowed = false;
    expect(access.targetOf(opened.label, secret)).toBeUndefined();
    const again = access.open(TARGET);
    expect(access.enter(again.label, again.enterToken)).toBeUndefined();
  });
});
