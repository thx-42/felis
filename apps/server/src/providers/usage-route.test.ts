import { usageReportSchema, workspaceSchema } from "@felis/shared";
import { expect, test } from "vitest";
import { createSignedInApp } from "../api/testing.ts";
import { pricingFrom } from "./pricing.ts";

const pricing = pricingFrom({});

test("serves the report to members and refuses bad ranges or outsiders", async () => {
  const server = await createSignedInApp({ pricing });
  try {
    const created = await server.browser.post("/api/workspaces", {
      name: "Maison",
      icon: "M",
      locale: "fr",
      timezone: "Europe/Paris",
    });
    const workspaceId = workspaceSchema.parse(await created.json()).id;
    const ok = await server.browser.get(
      `/api/workspaces/${workspaceId}/usage?range=7d`,
    );
    expect(ok.status).toBe(200);
    const report = usageReportSchema.parse(await ok.json());
    expect(report.range).toBe("7d");
    expect(report.buckets).toHaveLength(7);
    expect(report.totals).toMatchObject({ tokens: 0, runs: 0, cost: null });
    expect(report.paid).toBe(0);
    const bad = await server.browser.get(
      `/api/workspaces/${workspaceId}/usage?range=all`,
    );
    expect(bad.status).toBe(400);
    const outsider = await server.signInSecondAccount();
    const refused = await outsider.get(
      `/api/workspaces/${workspaceId}/usage?range=7d`,
    );
    expect(refused.status).toBe(404);
  } finally {
    await server.cleanup();
  }
});
