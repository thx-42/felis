import { type PhoneLinkClaim, phoneLinkOpenedSchema } from "@felis/shared";
import { expect } from "vitest";
import { z } from "zod";
import { mobileClientId } from "../../auth/auth.ts";
import { button, sees, shot } from "./actions.ts";
import { type World, watch } from "./world.ts";

const askedSchema = z.object({
  device_code: z.string(),
  user_code: z.string(),
});
const tokenSchema = z.object({ access_token: z.string() });

/** The phone app's side, played by plain requests. */
function phoneOf(origin: string) {
  return async (path: string, body: unknown, headers = {}) => {
    const response = await fetch(`${origin}${path}`, {
      method: "POST",
      headers: { "content-type": "application/json", ...headers },
      body: JSON.stringify(body),
    });
    return { ok: response.ok, body: (await response.json()) as unknown };
  };
}

/** The app's web view: the bearer on the first request, then the cookie. */
async function opensInTheApp(world: World, token: string): Promise<void> {
  const { origin } = world.server;
  const context = await world.browser.newContext({
    locale: "fr-FR",
    viewport: { width: 390, height: 844 },
  });
  try {
    const page = await watch(context, world.problems);
    await page.addInitScript(() => {
      Reflect.set(globalThis, "felisMobile", {
        openSettings: () => Reflect.set(globalThis, "opened", true),
      });
    });
    const session = `${origin}/api/phone-session?to=${encodeURIComponent("/settings?section=notifications")}`;
    await page.route(session, (route) =>
      route.continue({
        headers: {
          ...route.request().headers(),
          authorization: `Bearer ${token}`,
        },
      }),
    );
    await page.goto(session);
    expect(new URL(page.url()).pathname).toBe("/settings");
    await button(page, "Réglages de ce téléphone").click();
    expect(await page.evaluate(() => Reflect.get(globalThis, "opened"))).toBe(
      true,
    );
    await shot(page, "phone-app-settings");
  } finally {
    await context.close();
  }
}

/** Tranche 34: the QR code, the owner's yes, then felis in the phone app. */
export async function linksAPhone(world: World): Promise<void> {
  const { page, server } = world;
  const phone = phoneOf(server.origin);
  await page.goto(`${server.origin}/settings?section=security`);
  const opened = page.waitForResponse((response) =>
    response.url().endsWith("/api/phone-links"),
  );
  await button(page, "Relier un téléphone").click();
  const { code } = phoneLinkOpenedSchema.parse(await (await opened).json());
  await page.getByRole("img", { name: "QR code pour relier" }).waitFor();
  await shot(page, "phone-qr-code");

  const asked = askedSchema.parse(
    (await phone("/api/auth/device/code", { client_id: mobileClientId })).body,
  );
  const userCode = asked.user_code;
  const claim: PhoneLinkClaim = { code, userCode, device: "iPhone de test" };
  expect((await phone("/api/phone-links/claim", claim)).ok).toBe(true);
  await sees(page, "Relier « iPhone de test » ?");
  await sees(page, `${userCode.slice(0, 4)}-${userCode.slice(4)}`);
  await shot(page, "phone-confirm");
  await button(page, "Relier").click();
  await sees(page, "« iPhone de test » est relié.");

  const granted = await phone("/api/auth/device/token", {
    grant_type: "urn:ietf:params:oauth:grant-type:device_code",
    device_code: asked.device_code,
    client_id: mobileClientId,
  });
  const token = tokenSchema.parse(granted.body).access_token;
  await opensInTheApp(world, token);
  const bearer = {
    authorization: `Bearer ${token}`,
    origin: server.origin,
  };
  expect((await phone("/api/auth/sign-out", {}, bearer)).ok).toBe(true);
}
