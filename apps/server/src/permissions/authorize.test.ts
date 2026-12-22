import { expect, test } from "vitest";
import { authorize } from "./authorize.ts";

const self = { actorMemberId: "a", targetMemberId: "a" };
const full = { computer: true as const };
const asking = { computer: true as const, access: "ask" as const };

test("lets an agent offer choices and propose its own identity", () => {
  expect(authorize({ ...self, action: "choices.ask" })).toBe("allow");
  expect(authorize({ ...self, action: "profile.propose" })).toBe("allow");
  expect(authorize({ ...self, action: "user.ask" })).toBe("allow");
});

test("refuses anything else, and anything about another member", () => {
  expect(authorize({ ...self, action: "profile.apply" })).toBe("deny");
  const other = { actorMemberId: "a", targetMemberId: "b", powers: full };
  expect(authorize({ ...other, action: "profile.propose" })).toBe("deny");
  expect(authorize({ ...other, action: "computer.exec" })).toBe("deny");
});

test("keeps the computer closed to an agent without one", () => {
  expect(authorize({ ...self, action: "computer.read" })).toBe("deny");
  expect(authorize({ ...self, action: "computer.exec", powers: {} })).toBe(
    "deny",
  );
});

test("sending a file follows computer permissions and is blocked during planning", () => {
  expect(authorize({ ...self, action: "computer.send" })).toBe("deny");
  expect(authorize({ ...self, action: "computer.send", powers: asking })).toBe(
    "ask",
  );
  expect(
    authorize({
      ...self,
      action: "computer.send",
      powers: full,
      planning: true,
    }),
  ).toBe("deny");
  expect(authorize({ ...self, action: "computer.send", powers: full })).toBe(
    "allow",
  );
});

test("opens the computer in full access, and asks when set to", () => {
  expect(authorize({ ...self, action: "computer.exec", powers: full })).toBe(
    "allow",
  );
  expect(authorize({ ...self, action: "computer.write", powers: full })).toBe(
    "allow",
  );
  expect(authorize({ ...self, action: "computer.exec", powers: asking })).toBe(
    "ask",
  );
  expect(authorize({ ...self, action: "computer.write", powers: asking })).toBe(
    "ask",
  );
  expect(authorize({ ...self, action: "computer.read", powers: asking })).toBe(
    "allow",
  );
  expect(authorize({ ...self, action: "computer.reset", powers: full })).toBe(
    "deny",
  );
});

test("an MCP tool needs the server to be given, and follows the human's word", () => {
  const read = { server: "git", tool: "list", readOnly: true };
  const write = { server: "git", tool: "push", readOnly: false };
  const call = { ...self, action: "mcp.call" };
  const asking = {
    access: "ask" as const,
    mcp: [{ server: "git" }],
  };
  expect(authorize({ ...call, mcp: write, powers: {} })).toBe("deny");
  expect(authorize({ ...call, mcp: read, powers: asking })).toBe("allow");
  expect(authorize({ ...call, mcp: write, powers: asking })).toBe("ask");
  const chosen = {
    mcp: [{ server: "git", tools: { list: "deny", push: "ask" } as const }],
  };
  expect(authorize({ ...call, mcp: read, powers: chosen })).toBe("deny");
  expect(authorize({ ...call, mcp: write, powers: chosen })).toBe("ask");
  const planning = { ...call, planning: true, powers: { mcp: asking.mcp } };
  expect(authorize({ ...planning, mcp: write })).toBe("deny");
  expect(authorize({ ...planning, mcp: read })).toBe("allow");
});

test("running code in the browser server's process is never allowed", () => {
  const unsafe = {
    server: "browser",
    tool: "browser_run_code_unsafe",
    readOnly: false,
  };
  const ticked = {
    mcp: [
      {
        server: "browser",
        tools: { browser_run_code_unsafe: "allow" as const },
      },
    ],
  };
  expect(
    authorize({ ...self, action: "mcp.call", mcp: unsafe, powers: ticked }),
  ).toBe("deny");
});

test("an agent changes another only as its roles say (D-244)", () => {
  const nothing = { locked: false, manages: false, asChief: "no" as const };
  const on = (kind: string, standing: object, rest: object = {}) =>
    authorize({
      actorMemberId: "minou",
      targetMemberId: "pixel",
      action: `agent.${kind}`,
      standing: { ...nothing, ...standing },
      ...rest,
    });
  expect(on("update", {})).toBe("deny");
  expect(on("update", { asChief: "alone" })).toBe("allow");
  expect(on("retire", { asChief: "ask" })).toBe("ask");
  expect(on("retire", { manages: true })).toBe("allow");
  // A lock wins over everything, and so does a plan.
  expect(on("update", { manages: true, locked: true })).toBe("deny");
  expect(on("update", { manages: true }, { planning: true })).toBe("deny");
  // Itself: never, but it is the one that makes another.
  const itself = { targetMemberId: "minou" };
  expect(on("update", { manages: true }, itself)).toBe("deny");
  expect(on("create", { asChief: "ask" }, itself)).toBe("ask");
  expect(
    authorize({ ...self, action: "agent.update", targetMemberId: "pixel" }),
  ).toBe("deny");
});

test("an agent gives a role only when the roles let it (D-244)", () => {
  const give = {
    actorMemberId: "minou",
    targetMemberId: "pixel",
    action: "role.give",
  };
  expect(authorize({ ...give, mayGiveRole: true })).toBe("allow");
  expect(authorize(give)).toBe("deny");
  expect(authorize({ ...give, mayGiveRole: true, planning: true })).toBe(
    "deny",
  );
});

test("an agent moves a workflow's output only on a human's word (D-086)", () => {
  const move = { ...self, action: "workflow.move" };
  expect(authorize({ ...move, humanAsked: true })).toBe("allow");
  expect(authorize(move)).toBe("deny");
  expect(authorize({ ...move, humanAsked: false })).toBe("deny");
});

test("lets an agent write to those the org chart puts in its reach (D-131)", () => {
  const to = (target: string, reach: string[] | null) =>
    authorize({
      actorMemberId: "a",
      targetMemberId: target,
      action: "agent.message",
      reach,
    });
  expect(to("chief", ["chief", "mate"])).toBe("allow");
  expect(to("stranger", ["chief", "mate"])).toBe("deny");
  expect(to("stranger", null)).toBe("allow");
  expect(to("a", null)).toBe("deny");
});

test("an assignment follows the reach, and assigning oneself is open", () => {
  const assign = (target: string, reach: string[] | null) =>
    authorize({
      actorMemberId: "a",
      targetMemberId: target,
      action: "board.assign",
      reach,
    });
  expect(assign("other", null)).toBe("allow");
  expect(assign("report", ["chief", "report"])).toBe("allow");
  expect(assign("stranger", ["chief", "report"])).toBe("deny");
  expect(assign("a", [])).toBe("allow");
});

test("the board is read at any time, but written only outside a plan", () => {
  expect(authorize({ ...self, action: "board.read" })).toBe("allow");
  expect(authorize({ ...self, action: "board.read", planning: true })).toBe(
    "allow",
  );
  expect(authorize({ ...self, action: "board.write" })).toBe("allow");
  expect(authorize({ ...self, action: "board.write", planning: true })).toBe(
    "deny",
  );
});

test("a project is read with `read`, changed only with `edit` and outside a plan", () => {
  const on = (action: string, projectRight?: "none" | "read" | "edit") =>
    authorize({ ...self, action, projectRight });
  expect(on("project.read")).toBe("deny");
  expect(on("project.read", "none")).toBe("deny");
  expect(on("project.read", "read")).toBe("allow");
  expect(on("project.write", "read")).toBe("deny");
  expect(on("project.push", "read")).toBe("deny");
  expect(on("project.write", "edit")).toBe("allow");
  expect(on("project.push", "edit")).toBe("allow");
  expect(on("project.unknown", "edit")).toBe("deny");
  expect(
    authorize({
      ...self,
      action: "project.write",
      projectRight: "edit",
      planning: true,
    }),
  ).toBe("deny");
  expect(
    authorize({
      ...self,
      action: "project.write",
      projectRight: "edit",
      powers: { access: "ask" },
    }),
  ).toBe("ask");
  expect(
    authorize({
      actorMemberId: "a",
      targetMemberId: "b",
      action: "project.read",
      projectRight: "edit",
    }),
  ).toBe("deny");
});

test("a session's mode decides what a project edit, command and push ask, never beyond the right or a plan", () => {
  const ask = { computer: true, access: "ask" } as const;
  const on = (
    action: string,
    mode: "supervised" | "edits" | "auto" | "full",
    extra: Partial<Parameters<typeof authorize>[0]> = {},
  ) =>
    authorize({
      actorMemberId: "a",
      targetMemberId: "a",
      action,
      powers: ask,
      projectRight: "edit",
      mode,
      ...extra,
    });
  const rows = (mode: "supervised" | "edits" | "auto" | "full") =>
    ["project.write", "project.exec", "project.push"].map((a) => on(a, mode));
  expect(rows("supervised")).toEqual(["ask", "ask", "ask"]);
  expect(rows("edits")).toEqual(["allow", "ask", "ask"]);
  expect(rows("auto")).toEqual(["allow", "allow", "ask"]);
  // A human's explicit "full access" for the session outweighs the agent's "ask".
  expect(rows("full")).toEqual(["allow", "allow", "allow"]);
  expect(on("project.read", "supervised", { projectRight: "read" })).toBe(
    "allow",
  );
  expect(on("project.exec", "full", { projectRight: "read" })).toBe("deny");
  expect(on("project.exec", "full", { planning: true })).toBe("deny");
  expect(on("project.exec", "full", { projectRight: "none" })).toBe("deny");
  // Without a mode, the agent's own access still decides.
  expect(
    authorize({
      actorMemberId: "a",
      targetMemberId: "a",
      action: "project.exec",
      powers: ask,
      projectRight: "edit",
    }),
  ).toBe("ask");
});

test("planning refuses what schedules or changes something later", () => {
  const self = { actorMemberId: "a", targetMemberId: "a" };
  for (const action of [
    "wakeup.schedule",
    "event.create",
    "event.delete",
    "workflow.draft",
  ] as const) {
    expect(authorize({ ...self, action })).toBe("allow");
    expect(authorize({ ...self, action, planning: true })).toBe("deny");
  }
});
