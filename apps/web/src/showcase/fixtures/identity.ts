import { on } from "../fake-api.ts";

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
  name: "Maison",
  icon: "M",
  color: "#7b93ff",
  cat: null,
  locale: "fr",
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
  appearance: { hue, pattern: "stripes" },
  provider: "demo",
  model: "demo",
  busy: false,
  memberSince: now,
});
const agents = [
  agent("minou", "Minou", 275, "Agent principal"),
  agent("caramel", "Caramel", 50, "Courrier"),
  agent("luna", "Luna", 305, "Voyages"),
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
  members: [
    {
      id: "m-camille",
      kind: "human",
      handle: "camille",
      displayName: "Camille",
    },
    ...agents.map((a) => ({
      id: `m-${a.handle}`,
      kind: "agent",
      handle: a.handle,
      displayName: a.name,
      agentId: a.id,
      appearance: a.appearance,
      title: a.title,
    })),
  ],
  rooms: [
    {
      id: "r-general",
      name: "général",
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
