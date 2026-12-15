import { Hono } from "hono";
import { expect, test } from "vitest";
import { AppError } from "../errors.ts";
import { errorHandler } from "./errors.ts";

test("a spawner's refusal is a known state, not a server failure", async () => {
  const app = new Hono()
    .get("/", () => {
      throw new AppError("COMPUTER_NOT_FOUND", "computers:errors.spawner", {
        params: { detail: "The browser is not running." },
      });
    })
    .onError(errorHandler());

  const response = await app.request("/");

  expect(response.status).toBe(409);
  expect(await response.json()).toMatchObject({ code: "COMPUTER_NOT_FOUND" });
});

test("known error codes keep their HTTP status", async () => {
  const cases = [
    ["ALREADY_DECIDED", 409, "runs:errors.alreadyDecided"],
    ["NOT_A_SUBSCRIPTION", 409, "api:errors.notASubscription"],
    ["VAPID_KEY_MISSING", 503, "common:errors.vapidKeyFailed"],
    ["SECRET_NOT_FOUND", 404, "common:errors.vault.secretNotFound"],
    ["SPAWNER_OFFLINE", 503, "computers:errors.offline"],
    ["SPAWNER_TIMEOUT", 504, "computers:errors.timeout"],
    ["SPAWNER_BAD_REPLY", 502, "computers:errors.badReply"],
  ] as const;
  for (const [code, status, key] of cases) {
    const app = new Hono()
      .get("/", () => {
        throw new AppError(code, key);
      })
      .onError(errorHandler());
    const response = await app.request("/");
    expect(response.status, code).toBe(status);
    expect(await response.json()).toMatchObject({ code });
  }
});
