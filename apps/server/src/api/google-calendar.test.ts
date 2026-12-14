// Google Calendar through the human's own OAuth client (D-103).
import {
  googleCalendarStartedSchema,
  sensorsSchema,
  workspaceSchema,
} from "@felis/shared";
import { afterEach, expect, test } from "vitest";
import { sensor } from "../db/schema.ts";
import { connectionOf } from "../proactive/caldav.ts";
import { createSignedInApp } from "./testing.ts";

let server: Awaited<ReturnType<typeof createSignedInApp>>;
afterEach(() => server.cleanup());

const asked: URLSearchParams[] = [];

/** Google's token endpoint: a refresh token unless told otherwise. */
function google(tokens: Record<string, string>): typeof fetch {
  return async (_url, init) => {
    asked.push(new URLSearchParams(String(init?.body)));
    return Response.json(tokens);
  };
}

async function setUp(tokens: Record<string, string>) {
  asked.length = 0;
  server = await createSignedInApp({ googleFetch: google(tokens) });
  const workspaceId = workspaceSchema.parse(
    await (
      await server.browser.post("/api/workspaces", {
        name: "Maison",
        icon: "M",
        locale: "fr",
        timezone: "Europe/Paris",
      })
    ).json(),
  ).id;
  const started = await server.browser.post(
    `/api/workspaces/${workspaceId}/sensors/google`,
    {
      name: "Agenda Google",
      user: "teo@gmail.com",
      clientId: "client-123.apps.googleusercontent.com",
      clientSecret: "GOCSPX-secret",
    },
  );
  const { url } = googleCalendarStartedSchema.parse(await started.json());
  const state = new URL(url).searchParams.get("state") ?? "";
  const back = (code: string) =>
    server.browser.get(
      `/api/google-calendar/callback?state=${state}&code=${code}`,
    );
  return { workspaceId, url: new URL(url), back };
}

test("signs in with Google and keeps only references in the sensor", async () => {
  const { workspaceId, url, back } = await setUp({
    access_token: "ya29.access",
    refresh_token: "1//refresh",
    expires_in: "3599",
  });
  expect(url.origin + url.pathname).toBe(
    "https://accounts.google.com/o/oauth2/v2/auth",
  );
  expect(url.searchParams.get("access_type")).toBe("offline");
  expect(url.searchParams.get("redirect_uri")).toMatch(
    /\/api\/google-calendar\/callback$/,
  );
  const response = await back("code-from-google");
  expect(response.headers.get("location")).toBe(
    `/w/${workspaceId}/settings?section=sensors&google=connected`,
  );
  expect(asked[0]?.get("code")).toBe("code-from-google");
  expect(asked[0]?.get("client_secret")).toBe("GOCSPX-secret");

  const list = sensorsSchema.parse(
    await (
      await server.browser.get(`/api/workspaces/${workspaceId}/sensors`)
    ).json(),
  );
  expect(list.sensors[0]?.config).toMatchObject({
    kind: "caldav",
    url: "https://apidata.googleusercontent.com/caldav/v2/",
    user: "teo@gmail.com",
    google: { clientId: "client-123.apps.googleusercontent.com" },
  });
  const stored = server.db.select().from(sensor).get();
  expect(JSON.stringify(stored?.config)).not.toMatch(/refresh|GOCSPX/);
  if (stored?.config.kind !== "caldav") throw new Error("Not a calendar.");
  const resolve = (ref: string) => server.vault.resolve(workspaceId, ref);
  expect(connectionOf(stored.config, resolve)).toMatchObject({
    password: "1//refresh",
    google: { clientSecret: "GOCSPX-secret" },
  });
});

test("a state is spent once; no refresh token, no sensor", async () => {
  const { workspaceId, back } = await setUp({ access_token: "ya29.only" });
  const first = await back("code");
  expect(first.headers.get("location")).toContain("google=refused");
  const again = await back("code");
  expect(again.headers.get("location")).toContain("google=expired");
  const list = sensorsSchema.parse(
    await (
      await server.browser.get(`/api/workspaces/${workspaceId}/sensors`)
    ).json(),
  );
  expect(list.sensors).toEqual([]);
});

test("signs in to Gmail with the read-only scope and keeps only references", async () => {
  asked.length = 0;
  server = await createSignedInApp({
    googleFetch: google({ access_token: "ya29.a", refresh_token: "1//gm" }),
  });
  const workspaceId = workspaceSchema.parse(
    await (
      await server.browser.post("/api/workspaces", {
        name: "Maison",
        icon: "M",
        locale: "fr",
        timezone: "Europe/Paris",
      })
    ).json(),
  ).id;
  const started = await server.browser.post(
    `/api/workspaces/${workspaceId}/sensors/gmail`,
    {
      name: "Ma boîte Gmail",
      user: "teo@gmail.com",
      clientId: "client-123.apps.googleusercontent.com",
      clientSecret: "GOCSPX-secret",
    },
  );
  const { url } = googleCalendarStartedSchema.parse(await started.json());
  const parsed = new URL(url);
  expect(parsed.searchParams.get("scope")).toBe(
    "https://www.googleapis.com/auth/gmail.readonly",
  );
  const state = parsed.searchParams.get("state") ?? "";
  await server.browser.get(
    `/api/google-calendar/callback?state=${state}&code=c`,
  );

  const list = sensorsSchema.parse(
    await (
      await server.browser.get(`/api/workspaces/${workspaceId}/sensors`)
    ).json(),
  );
  expect(list.sensors[0]).toMatchObject({
    kind: "gmail",
    name: "Ma boîte Gmail",
    config: {
      user: "teo@gmail.com",
      google: { clientId: "client-123.apps.googleusercontent.com" },
    },
  });
  const stored = server.db.select().from(sensor).get();
  expect(JSON.stringify(stored?.config)).not.toMatch(/1\/\/gm|GOCSPX/);
  if (stored?.config.kind !== "gmail") throw new Error("Not Gmail.");
  expect(server.vault.resolve(workspaceId, stored.config.password)).toBe(
    "1//gm",
  );
});
