import { expect, test } from "vitest";
import { type SearchLabels, searchEntries } from "./search-entries.ts";
import { matchScore } from "./search-match.ts";

const space = (name: string, keywords: string) => ({ name, keywords });
const labels = {
  spaces: {
    projects: space("Projets", ""),
    tasks: space("Tâches", "tableau"),
    agenda: space("Agenda", "calendrier"),
    library: space("Bibliothèque", "notes"),
    safe: space("Coffre-fort", "secrets"),
    workflows: space("Workflows", "automatisations"),
    agentTalks: space("Entre agents", ""),
    org: space("Organigramme", "hiérarchie"),
  },
  memory: "Mémoire",
  skills: "Skills",
  messages: "Messages",
  agents: "Agents",
  settings: "Paramètres",
  settingsSections: {},
  workspaceSections: {},
  agentTabs: {},
} as unknown as SearchLabels;
const entries = searchEntries(
  {
    workspaces: [{ id: "maison", name: "Maison" }],
    sidebars: {},
    dms: [],
    agents: [],
  },
  labels,
);

const found = (query: string) =>
  entries
    .filter((item) => matchScore(item.crumbs, item.keywords, query) > 0)
    .map((item) => item.id);

test("finds each space of a workspace, by its name or another word", () => {
  expect(found("workflow")).toContain("workflows:maison");
  expect(found("calendrier")).toContain("agenda:maison");
  expect(found("hierarchie")).toContain("org:maison");
  const memory = entries.find((item) => item.id === "memory:maison");
  expect(memory?.href).toBe("/w/maison/library?tab=memory");
});
