import type { IconName } from "../kit/icon.tsx";
import type { WorkspaceSection } from "../manage/workspace-sections.ts";
import { isPage, type ProviderTab } from "./provider-tabs.ts";
import type { SettingsSection } from "./settings-sections.ts";

export const menuGroups = ["models", "linked", "you", "space", "app"] as const;
export type MenuGroup = (typeof menuGroups)[number];

/** Where a line of the list leads: one's own settings, a space's, or the state page. */
export type MenuTarget =
  | { kind: "own"; section: SettingsSection; tab?: ProviderTab }
  | { kind: "space"; section: WorkspaceSection; tab?: ProviderTab }
  | { kind: "status" };

export type MenuKey =
  | "providers"
  | "usage"
  | "limits"
  | "interfaces"
  | "gateway"
  | "sensors"
  | "mcp"
  | "code"
  | "machines"
  | "profile"
  | "security"
  | "voice"
  | "notifications"
  | "appearance"
  | "general"
  | "members"
  | "roles"
  | "intake"
  | "resources"
  | "activity"
  | "status"
  | "updates";

export type MenuEntry = {
  key: MenuKey;
  group: MenuGroup;
  icon: IconName;
  target: MenuTarget;
};

/** What the reader may open, and where they are. */
export type MenuContext = {
  /** The pages of the space's settings they may open; none in one's own space. */
  sections: readonly WorkspaceSection[];
  /** In one's own space, whether it has accounts of its own. */
  ownProviders: boolean;
  own: boolean;
  isAdmin: boolean;
  inDesktop: boolean;
};

const icons: Record<MenuKey, IconName> = {
  providers: "bolt",
  usage: "list",
  limits: "half",
  interfaces: "palette",
  gateway: "msg",
  sensors: "cal",
  mcp: "all",
  code: "code",
  machines: "screen",
  profile: "ppl",
  security: "lock",
  voice: "mic",
  notifications: "bell",
  appearance: "half",
  general: "gear",
  members: "ppl",
  roles: "team",
  intake: "file",
  resources: "data",
  activity: "list",
  status: "info",
  updates: "up",
};

type Draft = [MenuKey, MenuGroup, MenuTarget | undefined];

/** The page of the space around, or of one's own when it is one's own. */
function shared(context: MenuContext, section: "gateway" | "sensors" | "mcp") {
  if (context.own) return { kind: "own", section } as const;
  return context.sections.includes(section)
    ? ({ kind: "space", section } as const)
    : undefined;
}

function models(context: MenuContext, tab: ProviderTab) {
  const section = "providers";
  if (context.own)
    return context.ownProviders
      ? ({ kind: "own", section, tab } as const)
      : undefined;
  return context.sections.includes(section)
    ? ({ kind: "space", section, tab } as const)
    : undefined;
}

/** The code settings of a workspace, for those who may change its AI settings. */
function codeSpace(context: MenuContext): MenuTarget | undefined {
  return !context.own && context.sections.includes("code")
    ? { kind: "space", section: "code" }
    : undefined;
}

/** The machines' page: the first of its parts the reader may open. */
function machines(context: MenuContext): MenuTarget | undefined {
  if (context.isAdmin) return { kind: "own", section: "machines" };
  if (context.sections.includes("computers"))
    return { kind: "space", section: "computers" };
  return context.inDesktop ? { kind: "own", section: "mac" } : undefined;
}

const you = [
  "profile",
  "security",
  "voice",
  "notifications",
  "appearance",
] as const;
const ofSpace = [
  "general",
  "members",
  "roles",
  "intake",
  "resources",
  "activity",
] as const;

/** Every setting on one list, whoever it belongs to. */
export function menuEntries(context: MenuContext): MenuEntry[] {
  const drafts: Draft[] = [
    ["providers", "models", models(context, "accounts")],
    ["usage", "models", models(context, "usage")],
    ["limits", "models", models(context, "limits")],
    ["gateway", "linked", shared(context, "gateway")],
    ["sensors", "linked", shared(context, "sensors")],
    ["mcp", "linked", shared(context, "mcp")],
    ["code", "linked", codeSpace(context)],
    ["machines", "linked", machines(context)],
    ...you.map((key): Draft => [key, "you", { kind: "own", section: key }]),
    ...ofSpace.map(
      (key): Draft => [
        key,
        "space",
        context.sections.includes(key)
          ? { kind: "space", section: key }
          : undefined,
      ],
    ),
    [
      "interfaces",
      "app",
      context.own
        ? { kind: "own", section: "providers", tab: "interfaces" }
        : models(context, "interfaces"),
    ],
    ["status", "app", { kind: "status" }],
    // The instance's version for its administrator, the app's for anyone.
    [
      "updates",
      "app",
      context.isAdmin || context.inDesktop
        ? { kind: "own", section: "updates" }
        : undefined,
    ],
  ];
  return drafts.flatMap(([key, group, target]) =>
    target === undefined ? [] : [{ key, group, icon: icons[key], target }],
  );
}

/** The line of the list a page belongs to. */
export function menuKey(
  section: SettingsSection | WorkspaceSection,
  tab: ProviderTab | undefined,
): MenuKey {
  if (section === "providers")
    return tab !== undefined && isPage(tab) ? tab : "providers";
  if (section === "mac" || section === "computers") return "machines";
  if (section === "chat") return "profile";
  if (section === "preferences") return "appearance";
  return section === "messages" ? "notifications" : section;
}
