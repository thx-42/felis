import {
  defaultForThem,
  type ForThem,
  forThemKinds,
  forThemSchema,
  mergeForThem,
} from "@felis/shared";
import { expect, test } from "vitest";
import { authorize } from "./authorize.ts";
import { forRequester } from "./requester.ts";

const self = { actorMemberId: "a", targetMemberId: "a" };
const asked = (forThem: ForThem) => ({ memberId: "p", forThem });
const web = (answer: "y" | "a" | "n") =>
  asked({ ...defaultForThem, web: answer });

test("the stricter of the agent and the requester's role wins", () => {
  // web.search: the agent may always; the role decides.
  expect(
    authorize({ ...self, action: "web.search", requester: web("y") }),
  ).toBe("allow");
  expect(
    authorize({ ...self, action: "web.search", requester: web("a") }),
  ).toBe("ask");
  expect(
    authorize({ ...self, action: "web.search", requester: web("n") }),
  ).toBe("deny");
  // The agent asks first: a role's yes does not open it.
  const asking = { computer: true as const, access: "ask" as const };
  const computer = asked({ ...defaultForThem, computer: "y" });
  expect(
    authorize({
      ...self,
      action: "computer.exec",
      powers: asking,
      requester: computer,
    }),
  ).toBe("ask");
  // The agent may not: no role opens it.
  expect(
    authorize({ ...self, action: "computer.exec", requester: computer }),
  ).toBe("deny");
});

test("the owner and runs nobody asked for keep the agent's own verdict", () => {
  const owner = { memberId: "o", forThem: "owner" as const };
  expect(authorize({ ...self, action: "web.search", requester: owner })).toBe(
    "allow",
  );
  expect(authorize({ ...self, action: "web.search" })).toBe("allow");
});

test("the running turn's requester applies without being passed", () => {
  const verdict = forRequester(web("n"), () =>
    authorize({ ...self, action: "web.fetch" }),
  );
  expect(verdict).toBe("deny");
});

test("only their own documents opens no note, and a read-only tool stays open", () => {
  const reader = asked(forThemKinds.reader);
  expect(
    authorize({ ...self, action: "library.read", requester: reader }),
  ).toBe("deny");
  const mcp = { server: "s", tool: "t", readOnly: true };
  const powers = { mcp: [{ server: "s" }] };
  expect(
    authorize({ ...self, action: "mcp.call", mcp, powers, requester: reader }),
  ).toBe("allow");
  expect(
    authorize({
      ...self,
      action: "mcp.call",
      mcp: { ...mcp, readOnly: false },
      powers,
      requester: reader,
    }),
  ).toBe("deny");
});

test("several roles: the most permissive line wins", () => {
  const merged = mergeForThem([forThemKinds.reader, forThemKinds.member]);
  expect(merged).toMatchObject({ docScope: "all", create: "y", send: "a" });
});

test("paying is never a plain yes, talking never asks", () => {
  expect(forThemSchema.safeParse({ ...defaultForThem, pay: "y" }).success).toBe(
    false,
  );
  expect(
    forThemSchema.safeParse({ ...defaultForThem, talk: "a" }).success,
  ).toBe(false);
});
