import type { AgentSummary, Dm, Sidebar } from "@felis/shared";
import { agentAppearanceSchema } from "@felis/shared";
import { describe, expect, it } from "vitest";
import { quietRoom } from "../app-views/testing-room.ts";
import { workspaceSections } from "../manage/workspace-sections.ts";
import { settingsSections } from "../settings/settings-sections.ts";
import {
  type SearchEntry,
  type SearchLabels,
  searchEntries,
} from "./search-entries.ts";
import { fold, highlightRanges, matchScore } from "./search-match.ts";

const appearance = agentAppearanceSchema.parse({ hue: 40, pattern: "solid" });

const agent = (
  id: string,
  handle: string,
  name: string,
  title = "",
): AgentSummary => ({
  id,
  workspaceId: "maison",
  handle,
  name,
  title,
  description: "",
  appearance,
  provider: "anthropic",
  model: "claude",
  busy: false,
});
const agents = [
  agent("a1", "archiviste", "Archiviste", "Veille et archives"),
  agent("a2", "minou", "Minou"),
];

const sidebar: Sidebar = {
  categories: [],
  rooms: [
    {
      id: "voyages",
      name: "voyages",
      description: "Carnets et billets",
      memberIds: null,
      mainThreadId: "main-voyages",
      principalAgentMemberId: "m1",
      categoryId: null,
      ...quietRoom,
      threads: [],
    },
    {
      id: "salon-2",
      name: null,
      description: "",
      memberIds: null,
      mainThreadId: "main-salon-2",
      principalAgentMemberId: null,
      categoryId: null,
      ...quietRoom,
      threads: [],
    },
    {
      id: "secret",
      name: "secret",
      description: "",
      memberIds: ["m1"],
      mainThreadId: "main-secret",
      principalAgentMemberId: "m1",
      categoryId: null,
      ...quietRoom,
      readerIds: ["m1"],
      threads: [],
    },
  ],
  members: [
    { id: "h1", kind: "human", handle: "teo", displayName: "Teo" },
    {
      id: "m1",
      kind: "agent",
      handle: "archiviste",
      displayName: "Archiviste",
      agentId: "a1",
    },
    {
      id: "m2",
      kind: "agent",
      handle: "minou",
      displayName: "Minou",
      agentId: "a2",
    },
  ],
};

const dms: Dm[] = [
  {
    channelId: "c1",
    workspaceId: "maison",
    agentId: "a1",
    unread: 0,
    muted: false,
    threads: [
      { id: "dm-archiviste", title: "Conversation", main: true, unread: 0 },
    ],
  },
];
const labels: SearchLabels = {
  unnamedRoom: "sans nom",
  dms: "Messages directs",
  agents: "Agents",
  messages: "Messages",
  settings: "Paramètres",
  spaces: {
    projects: { name: "Projets", keywords: "" },
    tasks: { name: "Tâches", keywords: "tableau" },
    agenda: { name: "Agenda", keywords: "calendrier" },
    library: { name: "Bibliothèque", keywords: "notes" },
    safe: { name: "Coffre-fort", keywords: "secrets" },
    workflows: { name: "Workflows", keywords: "automatisations" },
    agentTalks: { name: "Entre agents", keywords: "" },
    org: { name: "Organigramme", keywords: "hiérarchie" },
  },
  memory: "Mémoire",
  skills: "Skills",
  settingsSections: {
    ...Object.fromEntries(settingsSections.map(({ id }) => [id, id])),
    profile: "Profil",
    security: "Sécurité",
    appearance: "Apparence",
    notifications: "Notifications",
    messages: "Messages",
    chat: "Discussion",
    preferences: "Préférences",
  } as SearchLabels["settingsSections"],
  workspaceSections: {
    ...Object.fromEntries(workspaceSections.map(({ id }) => [id, id])),
    mcp: "MCP",
  } as SearchLabels["workspaceSections"],
  agentTabs: {
    profile: "Profil",
    model: "Modèle",
    instructions: "Instructions",
    memory: "Mémoire",
    library: "Bibliothèque",
    appearance: "Apparence",
    computer: "Ordinateur",
    tools: "Outils",
  },
};

const entries = searchEntries(
  {
    workspaces: [{ id: "maison", name: "Maison" }],
    sidebars: { maison: sidebar },
    dms,
    agents,
  },
  labels,
);
function entry(id: string): SearchEntry {
  const found = entries.find((candidate) => candidate.id === id);
  if (found === undefined) throw new Error(`missing entry ${id}`);
  return found;
}

describe("searchEntries", () => {
  it("builds room crumbs and hrefs, naming unnamed rooms", () => {
    expect(entry("room:voyages")).toMatchObject({
      kind: "rooms",
      crumbs: ["Maison", "# voyages"],
      href: "/w/maison/t/main-voyages",
      keywords: ["Carnets et billets"],
      icon: "room",
    });
    expect(entry("room:salon-2").crumbs).toEqual(["Maison", "# sans nom"]);
    expect(entry("room:salon-2").keywords).toEqual([]);
  });

  it("lists only the agents present in each room", () => {
    expect(entry("room-agent:voyages:m1")).toMatchObject({
      kind: "agents",
      crumbs: ["Maison", "# voyages", "Archiviste"],
      href: "/w/maison/t/main-voyages",
      keywords: ["archiviste"],
      icon: "agent",
      agentId: "a1",
    });
    expect(entry("room-agent:secret:m1").href).toBe("/w/maison/t/main-secret");
    expect(entries.some((item) => item.id === "room-agent:secret:m2")).toBe(
      false,
    );
  });

  it("adds a DM entry only for agents that have one", () => {
    expect(entry("dm:a1")).toMatchObject({
      kind: "agents",
      crumbs: ["Messages directs", "Archiviste"],
      href: "/w/maison/t/dm-archiviste",
      keywords: ["archiviste", "Veille et archives"],
    });
    expect(entries.some((item) => item.id === "dm:a2")).toBe(false);
  });
});
describe("searchEntries features", () => {
  it("lists agents, their non-profile tabs and the feature pages", () => {
    expect(entry("agent:a1")).toMatchObject({
      crumbs: ["Agents", "Archiviste"],
      href: "/agents/a1",
      keywords: ["archiviste"],
      icon: "agent",
    });
    expect(entry("agent-tab:a1:model")).toMatchObject({
      kind: "features",
      crumbs: ["Agents", "Archiviste", "Modèle"],
      href: "/agents/a1?tab=model",
    });
    expect(entries.some((item) => item.id === "agent-tab:a1:profile")).toBe(
      false,
    );
    expect(entry("page:messages")).toMatchObject({
      href: "/messages",
      crumbs: ["Messages"],
      icon: "messages",
    });
    expect(entry("page:agents").href).toBe("/agents");
    expect(entry("settings:security").href).toBe("/settings?section=security");
    expect(entry("workspace-settings:maison:mcp")).toMatchObject({
      crumbs: ["Maison", "Paramètres", "MCP"],
      href: "/w/maison/settings?section=mcp",
      icon: "settings",
    });
    expect(entry("skills:maison")).toMatchObject({
      crumbs: ["Maison", "Bibliothèque", "Skills"],
      href: "/w/maison/library?tab=skills",
      icon: "library",
    });
    expect(entries.some((item) => item.id === "settings:skills")).toBe(false);
  });

  it("keeps workspaces, rooms, room agents, DMs, agents then features", () => {
    const order = [
      "workspace:maison",
      "room:voyages",
      "room-agent:voyages:m1",
      "dm:a1",
      "agent:a1",
      "page:messages",
    ].map((id) => entries.findIndex((item) => item.id === id));
    expect(order).toEqual([...order].sort((a, b) => a - b));
  });
});

describe("matchScore", () => {
  it("finds every word across crumbs", () => {
    expect(
      matchScore(["Paramètres", "MCP"], [], "parametres mcp"),
    ).toBeGreaterThan(0);
  });

  it("rewards a prefix of the last crumb only when it is the last crumb", () => {
    expect(matchScore(["Maison", "# voyages", "Archiviste"], [], "arch")).toBe(
      1,
    );
    expect(matchScore(["Maison", "Archiviste", "# voyages"], [], "arch")).toBe(
      0.5,
    );
  });

  it("rejects a query with a missing word", () => {
    expect(
      matchScore(["Maison", "# voyages", "Archiviste"], [], "arch zzz"),
    ).toBe(0);
  });

  it("matches words found only in keywords", () => {
    expect(
      matchScore(["Maison", "MCP"], ["parametres"], "parametres"),
    ).toBeGreaterThan(0);
  });

  it("scores an empty query as one", () => {
    expect(matchScore(["Maison"], [], "   ")).toBe(1);
  });
});

describe("highlightRanges", () => {
  it("lines indexes up with the original text through accents", () => {
    expect(fold("Paramètres")).toBe("parametres");
    expect(highlightRanges("Paramètres", "ramè")).toEqual([[2, 6]]);
  });

  it("merges overlapping words", () => {
    expect(highlightRanges("Archiviste", "arch chiv")).toEqual([[0, 6]]);
  });

  it("returns nothing when a word is missing", () => {
    expect(highlightRanges("Archiviste", "zzz")).toEqual([]);
  });
});
