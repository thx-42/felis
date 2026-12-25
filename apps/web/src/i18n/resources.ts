import { type Locale, locales } from "@felis/shared";
import fr_adoption from "./locales/fr/adoption.json" with { type: "json" };
import fr_agents from "./locales/fr/agents.json" with { type: "json" };
import fr_artifacts from "./locales/fr/artifacts.json" with { type: "json" };
import fr_auth from "./locales/fr/auth.json" with { type: "json" };
import fr_avatar from "./locales/fr/avatar.json" with { type: "json" };
import fr_birth from "./locales/fr/birth.json" with { type: "json" };
import fr_chat from "./locales/fr/chat.json" with { type: "json" };
import fr_common from "./locales/fr/common.json" with { type: "json" };
import fr_computer from "./locales/fr/computer.json" with { type: "json" };
import fr_devtools from "./locales/fr/devtools.json" with { type: "json" };
import fr_dms from "./locales/fr/dms.json" with { type: "json" };
import fr_gateway from "./locales/fr/gateway.json" with { type: "json" };
import fr_goals from "./locales/fr/goals.json" with { type: "json" };
import fr_interfaces from "./locales/fr/interfaces.json" with { type: "json" };
import fr_manage from "./locales/fr/manage.json" with { type: "json" };
import fr_mcp from "./locales/fr/mcp.json" with { type: "json" };
import fr_models from "./locales/fr/models.json" with { type: "json" };
import fr_onboarding from "./locales/fr/onboarding.json" with { type: "json" };
import fr_panel from "./locales/fr/panel.json" with { type: "json" };
import fr_people from "./locales/fr/people.json" with { type: "json" };
import fr_projects from "./locales/fr/projects.json" with { type: "json" };
import fr_rooms from "./locales/fr/rooms.json" with { type: "json" };
import fr_safe from "./locales/fr/safe.json" with { type: "json" };
import fr_settings from "./locales/fr/settings.json" with { type: "json" };
import fr_shell from "./locales/fr/shell.json" with { type: "json" };
import fr_showcase from "./locales/fr/showcase.json" with { type: "json" };
import fr_status from "./locales/fr/status.json" with { type: "json" };
import fr_updates from "./locales/fr/updates.json" with { type: "json" };
import fr_workflows from "./locales/fr/workflows.json" with { type: "json" };

const catalogFiles = import.meta.glob<Record<string, unknown>>(
  "./locales/*/*.json",
  {
    eager: true,
    import: "default",
  },
);

/**
 * Every language other than French, gathered from `locales/<language>/<namespace>.json`:
 * adding a language is adding its folder, with no import to write.
 */
function otherLocales(): Record<string, typeof fr> {
  const found: Record<string, Record<string, unknown>> = {};
  for (const [path, catalog] of Object.entries(catalogFiles)) {
    const [, , locale, file] = path.split("/");
    if (locale === undefined || file === undefined || locale === "fr") continue;
    const namespaces = found[locale] ?? {};
    namespaces[file.replace(".json", "")] = catalog;
    found[locale] = namespaces;
  }
  return Object.fromEntries(
    locales
      .filter((locale) => locale !== "fr")
      .map((locale) => [locale, found[locale] ?? {}]),
  ) as Record<string, typeof fr>;
}

const fr = {
  common: fr_common,
  agents: fr_agents,
  rooms: fr_rooms,
  artifacts: fr_artifacts,
  auth: fr_auth,
  avatar: fr_avatar,
  birth: fr_birth,
  chat: fr_chat,
  computer: fr_computer,
  devtools: fr_devtools,
  dms: fr_dms,
  gateway: fr_gateway,
  goals: fr_goals,
  adoption: fr_adoption,
  interfaces: fr_interfaces,
  manage: fr_manage,
  mcp: fr_mcp,
  models: fr_models,
  onboarding: fr_onboarding,
  panel: fr_panel,
  people: fr_people,
  projects: fr_projects,
  safe: fr_safe,
  settings: fr_settings,
  shell: fr_shell,
  showcase: fr_showcase,
  status: fr_status,
  updates: fr_updates,
  workflows: fr_workflows,
};

/** Every catalog, by locale then namespace: one namespace per feature folder. */
export const resources = { fr, ...otherLocales() } as Record<Locale, typeof fr>;

export type Namespace = keyof typeof fr;
export const namespaces = Object.keys(fr) as Namespace[];
