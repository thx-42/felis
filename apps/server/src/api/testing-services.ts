import { randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { pino } from "pino";
import { nightlyDevtools } from "../devtools/nightly.ts";
import { createWorkflowService } from "../proactive/workflows.ts";
import { pricingFrom } from "../providers/pricing.ts";
import { loadVapid } from "../push/vapid.ts";
import { createRunService } from "../runs/service.ts";
import { createHold } from "../updates/hold.ts";
import { createUpdates } from "../updates/service.ts";
import { noUpdates, type UpdateSource } from "../updates/source.ts";

// Faster scrypt cost for non-auth API tests (e.g. safe/guard); auth suites call
// createAuth() directly and exercise Better Auth's production scrypt settings.
export const fastPassword = {
  async hash(password: string): Promise<string> {
    const salt = randomBytes(16).toString("hex");
    const derived = scryptSync(password, salt, 32, { N: 1024, r: 8, p: 1 });
    return `${salt}:${derived.toString("hex")}`;
  },
  async verify({
    hash,
    password,
  }: {
    hash: string;
    password: string;
  }): Promise<boolean> {
    const [salt = "", keyHex = ""] = hash.split(":");
    const expected = Buffer.from(keyHex, "hex");
    const actual = scryptSync(password, salt, expected.length, {
      N: 1024,
      r: 8,
      p: 1,
    });
    return (
      actual.length === expected.length && timingSafeEqual(actual, expected)
    );
  },
};

/** The runs, the workflows and the updates of a test server. */
export function testServices(
  deps: Parameters<typeof createRunService>[0] & {
    dataDir: string;
    updateSource?: UpdateSource | undefined;
    /** A nightly's version: records model calls, serves the devtools (D-276). */
    nightly?: string | undefined;
    /** Test seams of the workflow HTTP node, for local mock servers. */
    workflowHttp?: { fetch?: typeof fetch; allowPrivateHosts?: boolean };
  },
) {
  const hold = createHold();
  const { db, dataDir, updateSource: source = noUpdates } = deps;
  const nightly = deps.nightly
    ? nightlyDevtools(deps.nightly, db, pino({ level: "silent" }))
    : {};
  const updates = createUpdates({
    db,
    dataDir,
    current: "1.0.0",
    source,
    hold,
  });
  const runs = createRunService({
    ...deps,
    devtools: nightly.recorder,
    held: hold.held,
    onRunEnded: (agentMemberId) => deps.projects?.turnEnded(agentMemberId),
  });
  const workflows = createWorkflowService({
    ...deps,
    runs,
    logger: pino({ level: "silent" }),
    ...(deps.workflowHttp ? { http: deps.workflowHttp } : {}),
  });
  return {
    runs,
    workflows,
    updates,
    codex: deps.codex,
    devtools: nightly.api,
    pricing: deps.pricing ?? pricingFrom({}),
  };
}

let fixtureVapid: ReturnType<typeof loadVapid> | undefined;
export function testVapid(dataDir: string, origin: string) {
  fixtureVapid ??= loadVapid(dataDir, origin);
  return fixtureVapid;
}
