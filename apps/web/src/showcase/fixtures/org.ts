import { showcaseCopy } from "../copy.ts";
import { on } from "../fake-api.ts";

const copy = showcaseCopy();
const rights = { workspace: false, agents: false, roles: false, rooms: false };
const chiefMay = { create: "ask", update: "ask", delete: "no" } as const;
const forThem = {
  talk: "y",
  others: "a",
  docScope: "mine",
  create: "y",
  receive: "y",
  send: "a",
  delete: "a",
  calendar: "y",
  mailread: "y",
  mailsend: "a",
  remind: "y",
  web: "y",
  computer: "a",
  pay: "n",
  vault: "n",
  manage: "n",
  decide: "first",
} as const;

on(/^\/api\/workspaces\/[^/]+\/org$/, () => ({
  groups: [
    {
      id: "g-voyage",
      name: copy.org.travel,
      color: "violet",
      chiefMemberId: "m-luna",
      position: 0,
    },
  ],
  places: [
    { memberId: "m-minou", reportsTo: "m-camille", groupId: null },
    { memberId: "m-luna", reportsTo: "m-minou", groupId: "g-voyage" },
    { memberId: "m-caramel", reportsTo: "m-luna", groupId: "g-voyage" },
    { memberId: "m-pixel", reportsTo: "m-luna", groupId: "g-voyage" },
    { memberId: "m-tofu", reportsTo: "m-minou", groupId: null },
    { memberId: "m-olive", reportsTo: "m-minou", groupId: null },
  ],
}));
on(/^\/api\/workspaces\/[^/]+\/roles$/, () => ({
  roles: [
    {
      id: "role-voyage",
      name: copy.org.travel,
      color: "violet",
      team: true,
      locked: true,
      chiefMemberId: "m-luna",
      rights,
      chiefMay,
      forThem,
      memberIds: ["m-luna", "m-caramel", "m-pixel"],
    },
  ],
  members: [
    { id: "m-camille", owner: true, agent: false },
    ...["minou", "caramel", "luna", "tofu", "pixel", "olive"].map((h) => ({
      id: `m-${h}`,
      owner: false,
      agent: true,
    })),
  ],
}));
on(/^\/api\/agents\/[^/]+\/hierarchy$/, () => ({
  directLine: null,
  heartbeat: null,
  launchGoals: false,
  lastWakeAt: null,
}));
on(/^\/api\/workspaces\/[^/]+\/agent-changes$/, () => ({ changes: [] }));
on(/^\/api\/workspaces\/[^/]+\/ai-settings$/, () => ({
  settings: {
    relay: [],
    defaultModel: null,
    defaultEffort: null,
    smallTasks: null,
    hiddenModels: [],
    agentCaps: {},
    spendCap: 20,
    warnSpend: true,
    warnSwitch: true,
    agentTurns: 10,
    subAgents: 2,
    cutLoops: true,
    uiStyle: "felis",
    checkUi: true,
    freePages: true,
    designFollows: "none",
    houseStyle: "",
  },
  usedByAgent: {},
  spent: 6.2,
  canEdit: false,
}));
