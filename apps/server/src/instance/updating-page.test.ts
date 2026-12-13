import { updatingSchema } from "@felis/shared";
import { expect, test } from "vitest";
import { updatingApp } from "./updating-page.ts";

test("every address says felis is updating, in the asker's language", async () => {
  let step: "backup" | "install" = "backup";
  const app = updatingApp(() => step);

  const health = await app.request("/api/health");
  expect(health.status).toBe(503);
  expect(updatingSchema.parse(await health.json()).step).toBe("backup");

  step = "install";
  const page = await app.request("/w/any/page", {
    headers: { "accept-language": "en" },
  });
  expect(page.status).toBe(503);
  expect(page.headers.get("cache-control")).toBe("no-store");
  const text = await page.text();
  expect(text).toContain("Felis is updating");
  expect(text).toContain("Installing");
});
