import { projectSessionSchema } from "@felis/shared";
import { isNotNull } from "drizzle-orm";
import { afterEach, expect, test } from "vitest";
import { member } from "../db/schema.ts";
import { startWithAgent } from "./project-agent-testing.ts";

let started: Awaited<ReturnType<typeof startWithAgent>>["setup"] | undefined;

afterEach(async () => {
  await started?.cleanup();
  started = undefined;
});

/** Asks for a session in a branch of its own, in a repository without a commit. */
async function firstSession(prepare: string) {
  const { setup, base } = await startWithAgent("edit", []);
  started = setup;
  await setup.sh(`rm -rf ./* .git && git init -q -b main && ${prepare}`);
  const agentMemberId = setup.server.db
    .select({ id: member.id })
    .from(member)
    .where(isNotNull(member.agentId))
    .get()?.id;
  const response = await setup.server.browser.post(`${base}/sessions`, {
    agentMemberId,
    title: "Un site pour Kumo",
  });
  return { setup, response };
}

test("an empty project takes its first request in a branch of its own", async () => {
  const { setup, response } = await firstSession("true");
  const session = projectSessionSchema.parse(await response.json());
  expect(session.branch).toMatch(/^session\/un-site-pour-kumo-/);
  expect((await setup.sh("git log --format=%s main")).stdout).toBe("Départ\n");
});

test("files nobody committed are left to the person, who is told so", async () => {
  const { setup, response } = await firstSession("echo one > a.txt");
  expect(await response.json()).toMatchObject({ code: "SESSION_NO_COMMIT" });
  expect((await setup.sh("git status --porcelain")).stdout).toBe("?? a.txt\n");
});
