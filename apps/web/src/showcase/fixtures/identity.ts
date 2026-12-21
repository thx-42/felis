import { agentAppearanceSchema } from "@felis/shared";
import { showcaseCopy, showcaseLocale } from "../copy.ts";
import { on } from "../fake-api.ts";

const copy = showcaseCopy();
const now = "2026-03-14T07:50:00.000Z";
const me = {
  id: "u-camille",
  handle: "camille",
  displayName: "Camille",
  description: null,
  avatarUrl: null,
  bannerUrl: null,
  appearance: null,
};
const workspace = {
  id: "ws-home",
  name: copy.workspace.home,
  icon: "M",
  color: "#7b93ff",
  cat: null,
  locale: showcaseLocale(),
  timezone: "Europe/Paris",
  avatarUrl: null,
};
const agent = (id: string, name: string, hue: number, title: string) => ({
  id: `a-${id}`,
  workspaceId: workspace.id,
  handle: id,
  name,
  title,
  description: "",
  appearance: agentAppearanceSchema.parse({ hue, pattern: "stripes" }),
  provider: "demo",
  model: "demo",
  busy: false,
  memberSince: now,
});
export const agents = [
  agent("minou", "Minou", 275, copy.agents.minou),
  agent("caramel", "Caramel", 50, copy.agents.caramel),
  agent("luna", "Luna", 305, copy.agents.luna),
  agent("tofu", "Tofu", 20, copy.agents.tofu),
  agent("pixel", "Pixel", 200, copy.agents.pixel),
  agent("olive", "Olive", 140, copy.agents.olive),
];
export const members = [
  {
    id: "m-camille",
    kind: "human" as const,
    handle: "camille",
    displayName: "Camille",
  },
  ...agents.map((a) => ({
    id: `m-${a.handle}`,
    kind: "agent" as const,
    handle: a.handle,
    displayName: a.name,
    agentId: a.id,
    appearance: a.appearance,
    title: a.title,
  })),
];

on(/^\/api\/auth\/get-session$/, () => ({
  session: {
    id: "s",
    userId: me.id,
    expiresAt: "2099-01-01T00:00:00.000Z",
    token: "t",
    createdAt: now,
    updatedAt: now,
  },
  user: {
    id: me.id,
    name: me.displayName,
    email: "camille@example.com",
    emailVerified: true,
    createdAt: now,
    updatedAt: now,
  },
}));
on(/^\/api\/setup$/, () => ({ installed: true }));
on(/^\/api\/me$/, () => ({ user: me, workspaces: [workspace] }));
on(/^\/api\/agents$/, () => ({ agents }));
on(/^\/api\/workspaces\/[^/]+\/sidebar$/, () => ({
  categories: [],
  members,
  rooms: [
    {
      id: "r-general",
      name: copy.workspace.general,
      description: "",
      readerIds: null,
      writerIds: null,
      mayWrite: true,
      mayManage: true,
      mainThreadId: "t-general",
      principalAgentMemberId: "m-minou",
      categoryId: null,
      muted: false,
      unread: 0,
      working: [],
      threads: [],
    },
  ],
}));

// What the shell asks for around every page.
on(/^\/api\/me\/space$/, () => ({
  ...workspace,
  id: "ws-me",
  name: copy.workspace.personal,
  icon: "C",
}));
on(/^\/api\/dms$/, () => ({ dms: [] }));
on(/^\/api\/instance\/docker$/, () => ({ available: true }));
on(/^\/api\/me\/presence$/, () => ({ choice: "online", status: "online" }));
on(/^\/api\/workspaces\/[^/]+\/statuses$/, () => ({
  statuses: Object.fromEntries(members.map((m) => [m.id, "online"])),
}));
on(/^\/api\/me\/room-unread$/, () => ({ workspaces: {} }));
// Not the administrator: the app reads a 404 as "no updates".
on(
  /^\/api\/updates$/,
  () =>
    new Response("{}", {
      status: 404,
      headers: { "content-type": "application/json" },
    }),
);
on(/^\/api\/workspaces\/[^/]+\/sessions$/, () => ({ sessions: [] }));
