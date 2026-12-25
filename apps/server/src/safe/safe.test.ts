// The vault space (D-097): opened by the password again and a 2FA code.
import {
  safeContentsSchema,
  safeItemDetailSchema,
  totpNow,
  workspaceSchema,
} from "@felis/shared";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createSignedInApp } from "../api/testing.ts";
import { testPassword } from "../auth/testing/account.ts";
import { enableTwoFactor, openSafe } from "./testing.ts";
import { createUnlocks, unlockIdleMs } from "./unlocks.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
let workspaceId: string;
beforeEach(async () => {
  server = await createSignedInApp();
  const created = await server.browser.post("/api/workspaces", {
    name: "Maison",
    icon: "M",
    locale: "fr",
    timezone: "Europe/Paris",
  });
  workspaceId = workspaceSchema.parse(await created.json()).id;
});
afterEach(() => server.cleanup());

const base = () => `/api/workspaces/${workspaceId}/safe`;
const tdac = (safeId: string) => ({
  safeId,
  name: "tdac",
  description: "Carte d’arrivée en Thaïlande",
  sites: ["tdac.immigration.go.th"],
  allAgents: false,
  agentIds: [],
  fields: {
    kind: "login",
    username: "teo@exemple.fr",
    password: "pa55-tdac",
    totp: "JBSWY3DPEHPK3PXP",
  },
});

describe("opening the vault", () => {
  it("asks for an authenticator app first", async () => {
    const { browser } = server;
    const state = await (await browser.get("/api/safe/state")).json();
    expect(state).toMatchObject({
      unlocked: false,
      twoFactor: false,
    });
    const refused = await browser.post("/api/safe/unlock", {
      password: testPassword,
      code: "123456",
    });
    expect(refused.status).toBe(409);
    expect((await browser.get(base())).status).toBe(403);
  });

  it("opens with a right code, refuses a wrong one, and locks on demand", async () => {
    const { browser } = server;
    const { totpURI } = await enableTwoFactor(browser);
    const wrong = await browser.post("/api/safe/unlock", {
      password: testPassword,
      code: "000000",
    });
    expect(wrong.status).toBe(403);
    const wrongPassword = await browser.post("/api/safe/unlock", {
      password: "not the password",
      code: totpNow(totpURI).code,
    });
    expect(await wrongPassword.json()).toMatchObject({
      code: "SAFE_BAD_PASSWORD",
    });
    const right = await browser.post("/api/safe/unlock", {
      password: testPassword,
      code: totpNow(totpURI).code,
    });
    expect(await right.json()).toMatchObject({ unlocked: true });
    expect((await browser.get(base())).status).toBe(200);
    expect((await browser.post("/api/safe/lock", {})).status).toBe(204);
    expect((await browser.get(base())).status).toBe(403);
  });

  it("takes a backup code once", async () => {
    const { browser } = server;
    const { backupCodes } = await enableTwoFactor(browser);
    const code = backupCodes[0] ?? "";
    const first = await browser.post("/api/safe/unlock", {
      password: testPassword,
      code,
      backup: true,
    });
    expect(first.status).toBe(200);
    const again = await browser.post(
      "/api/auth/two-factor/verify-backup-code",
      {
        code,
      },
    );
    expect(again.ok).toBe(false);
  });

  it("asks for the password again at each opening", async () => {
    const { browser } = server;
    const totpURI = await openSafe(browser);
    await browser.post("/api/safe/lock", {});
    const reopened = await browser.post("/api/safe/unlock", {
      code: totpNow(totpURI).code,
    });
    expect(reopened.status).toBe(400);
  });
});

describe("the idle timeout", () => {
  it("locks itself after five idle minutes, and each use pushes that back", () => {
    let now = 0;
    const unlocks = createUnlocks(() => now);
    unlocks.open("s");
    now = unlockIdleMs - 1;
    expect(unlocks.touch("s")).toBe(true);
    now += unlockIdleMs - 1;
    expect(unlocks.remaining("s")).toBe(1);
    now += 1;
    expect(unlocks.touch("s")).toBe(false);
  });
});

describe("items", () => {
  it("keeps a personal login, shows it to its owner only while open", async () => {
    const { browser } = server;
    await openSafe(browser);
    const contents = safeContentsSchema.parse(
      await (await browser.get(base())).json(),
    );
    const personal = contents.safes.find((safe) => safe.kind === "personal");
    expect(contents.safes).toHaveLength(2);
    const created = await browser.post(
      `${base()}/items`,
      tdac(personal?.id ?? ""),
    );
    expect(created.status).toBe(201);
    const item = safeItemDetailSchema.parse(await created.json());
    expect(item).toMatchObject({
      subtitle: "teo@exemple.fr",
      fields: { password: "pa55-tdac" },
    });
    const listed = JSON.stringify(await (await browser.get(base())).json());
    expect(listed).toContain("tdac.immigration.go.th");
    expect(listed).not.toContain("pa55-tdac");
    const twice = await browser.post(
      `${base()}/items`,
      tdac(personal?.id ?? ""),
    );
    expect(twice.status).toBe(409);
    await browser.post("/api/safe/lock", {});
    expect((await browser.get(`${base()}/items/${item.id}`)).status).toBe(403);
  });

  it("refuses a malformed card", async () => {
    const { browser } = server;
    await openSafe(browser);
    const contents = safeContentsSchema.parse(
      await (await browser.get(base())).json(),
    );
    const card = {
      ...tdac(contents.safes[0]?.id ?? ""),
      name: "visa",
      fields: {
        kind: "card",
        holder: "Teo",
        number: "4242",
        expiry: "13/28",
        cvc: "1",
      },
    };
    expect((await browser.post(`${base()}/items`, card)).status).toBe(400);
  });
});

describe("an item changed meanwhile", () => {
  it("keeps a newer password from a form opened before it", async () => {
    const { browser } = server;
    await openSafe(browser);
    const { safes } = safeContentsSchema.parse(
      await (await browser.get(base())).json(),
    );
    const first = tdac(safes[0]?.id ?? "");
    const opened = safeItemDetailSchema.parse(
      await (await browser.post(`${base()}/items`, first)).json(),
    );
    const put = (password: string) =>
      browser.get(`${base()}/items/${opened.id}`, {
        method: "PUT",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ...first,
          fields: { ...first.fields, password },
          unchangedSince: opened.updatedAt,
        }),
      });
    // Two changes in the same millisecond would look like one.
    await new Promise((resolve) => setTimeout(resolve, 5));
    expect((await put("newer")).status).toBe(200);
    expect((await put("older")).status).toBe(409);
    const kept = await browser.get(`${base()}/items/${opened.id}`);
    expect(await kept.json()).toMatchObject({ fields: { password: "newer" } });
  });
});
