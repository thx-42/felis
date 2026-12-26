import { readFileSync } from "node:fs";
import { join } from "node:path";
import { type Locale, locales } from "@felis/shared";
import fr_agents from "./locales/fr/agents.json" with { type: "json" };
import fr_api from "./locales/fr/api.json" with { type: "json" };
import fr_artifacts from "./locales/fr/artifacts.json" with { type: "json" };
import fr_auth from "./locales/fr/auth.json" with { type: "json" };
import fr_chat from "./locales/fr/chat.json" with { type: "json" };
import fr_common from "./locales/fr/common.json" with { type: "json" };
import fr_computers from "./locales/fr/computers.json" with { type: "json" };
import fr_followups from "./locales/fr/followups.json" with { type: "json" };
import fr_gateway from "./locales/fr/gateway.json" with { type: "json" };
import fr_goals from "./locales/fr/goals.json" with { type: "json" };
import fr_library from "./locales/fr/library.json" with { type: "json" };
import fr_machines from "./locales/fr/machines.json" with { type: "json" };
import fr_mcp from "./locales/fr/mcp.json" with { type: "json" };
import fr_projects from "./locales/fr/projects.json" with { type: "json" };
import fr_providers from "./locales/fr/providers.json" with { type: "json" };
import fr_representative from "./locales/fr/representative.json" with {
  type: "json",
};
import fr_runs from "./locales/fr/runs.json" with { type: "json" };
import fr_skills from "./locales/fr/skills.json" with { type: "json" };
import fr_updates from "./locales/fr/updates.json" with { type: "json" };

/**
 * The catalogs of any language other than French are read from their folder:
 * adding a language is adding `locales/<language>/`, with no import to write.
 */
function loadCatalogs(locale: Locale): typeof fr {
  const entries = Object.keys(fr).map((namespace) => {
    const file = join(
      import.meta.dirname,
      "locales",
      locale,
      `${namespace}.json`,
    );
    return [namespace, JSON.parse(readFileSync(file, "utf8"))];
  });
  return Object.fromEntries(entries) as typeof fr;
}

const fr = {
  common: fr_common,
  agents: fr_agents,
  api: fr_api,
  artifacts: fr_artifacts,
  auth: fr_auth,
  chat: fr_chat,
  computers: fr_computers,
  followups: fr_followups,
  gateway: fr_gateway,
  goals: fr_goals,
  library: fr_library,
  machines: fr_machines,
  mcp: fr_mcp,
  projects: fr_projects,
  providers: fr_providers,
  representative: fr_representative,
  runs: fr_runs,
  skills: fr_skills,
  updates: fr_updates,
};

/**
 * Every server catalog, by locale then namespace: one namespace per area.
 * Errors, texts written into the chat, and instructions given to models.
 */
export const resources = {
  fr,
  ...Object.fromEntries(
    locales
      .filter((locale) => locale !== "fr")
      .map((locale) => [locale, loadCatalogs(locale)]),
  ),
} as Record<Locale, typeof fr>;

export type Namespace = keyof typeof fr;
export const namespaces = Object.keys(fr) as Namespace[];
