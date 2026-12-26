import type { ProjectStarter } from "@felis/shared";
import {
  type CreateProject,
  createProjectSchema,
  type Machine,
  type Project,
  type ProjectResources,
  type ProjectState,
  type UpdateProject,
  updateProjectSchema,
  type VmAccount,
} from "@felis/shared";
import {
  type ResourcesDraft,
  resourcesBody,
  resourcesDraftOf,
} from "./resources.ts";

export type ProjectFilter = "all" | "running" | "archived";
export const projectFilters = ["all", "running", "archived"] as const;

const running: readonly ProjectState[] = ["running", "starting"];

/** The projects a filter keeps: « running » also covers the ones starting. */
export function filterProjects(
  projects: readonly Project[],
  filter: ProjectFilter,
): Project[] {
  return projects.filter((project) => {
    if (filter === "running") return running.includes(project.state);
    if (filter === "archived") return project.state === "archived";
    return true;
  });
}

export type ProjectDraft = {
  name: string;
  source: "empty" | "clone";
  /** The language a blank project starts with; none is an empty repository (D-182). */
  starter: ProjectStarter | "none";
  url: string;
  credential: string;
  /** A machine's id, or a boat account's choice (`boatChoiceId`). */
  machineId: string;
  /** The SSH key of a boat VM, a `{{vault:name}}` reference. */
  vmKeyRef: string;
  resources: ResourcesDraft;
  idleMinutes: 15 | 60 | 240 | null;
};

export const idleChoices = [15, 60, 240, null] as const;

/** The machine offered when none is listed: this server. */
export const localMachineId = "local";

/** The request body for a draft, or undefined while the draft is invalid. */
export function projectBody(draft: ProjectDraft): CreateProject | undefined {
  const source =
    draft.source === "empty"
      ? {
          kind: "empty",
          ...(draft.starter === "none" ? {} : { starter: draft.starter }),
        }
      : {
          kind: "clone",
          url: draft.url.trim(),
          ...(draft.credential.trim() === ""
            ? {}
            : { credential: draft.credential.trim() }),
        };
  const accountId = boatAccountOf(draft.machineId);
  const resources = resourcesBody(draft.resources);
  if (!resources) return undefined;
  const parsed = createProjectSchema.safeParse({
    name: draft.name,
    ...(accountId === null
      ? { machineId: draft.machineId }
      : { vm: { accountId, keyRef: draft.vmKeyRef.trim() } }),
    source,
    ...resources,
    idleMinutes: draft.idleMinutes,
  });
  return parsed.success ? parsed.data : undefined;
}

const boatPrefix = "boat:";

/** The choice of a VM of its own at a boat account. */
export const boatChoiceId = (accountId: string) => `${boatPrefix}${accountId}`;

/** The boat account a choice names; null for a machine. */
export function boatAccountOf(choiceId: string): string | null {
  return choiceId.startsWith(boatPrefix)
    ? choiceId.slice(boatPrefix.length)
    : null;
}

export type MachineChoice = {
  id: string;
  kind: Machine["kind"] | "boat";
  name: string;
  online: boolean;
};

/**
 * Machines to offer: the listed ones, or this server alone, then a VM of its
 * own at each boat account. A boat project's own VM is never offered (D-164).
 */
export function machineChoices(
  machines: readonly Machine[],
  accounts: readonly VmAccount[] = [],
): MachineChoice[] {
  const shared = machines.filter((machine) => machine.vmKind !== "boat");
  const listed: MachineChoice[] =
    shared.length === 0
      ? [{ id: localMachineId, kind: "local", name: "", online: true }]
      : shared.map((machine) => ({
          id: machine.id,
          kind: machine.kind,
          name: machine.name,
          online: machine.state === "online",
        }));
  const boats = accounts
    .filter((account) => account.kind === "boat")
    .map((account) => ({
      id: boatChoiceId(account.id),
      kind: "boat" as const,
      name: account.name,
      online: true,
    }));
  return [...listed, ...boats];
}

export type SettingsDraft = {
  name: string;
  resources: ResourcesDraft;
  idleMinutes: 15 | 60 | 240 | null;
  localNetwork: boolean;
  variables: Record<string, string>;
  /** The Git key, a `{{vault:name}}` reference; "" when there is none. */
  credential: string;
  /** The command « Lancer » runs; "" to detect it. */
  runCommand: string;
  /** The command « Problèmes » runs; "" to detect it. */
};

/** The settings form of a project, as it is now. */
export function settingsDraftOf(project: Project): SettingsDraft {
  return {
    name: project.name,
    resources: resourcesDraftOf(project.size, project),
    idleMinutes: idleChoices.find((c) => c === project.idleMinutes) ?? null,
    localNetwork: project.localNetwork,
    variables: { ...project.variables },
    credential: project.source.credential ?? "",
    runCommand: project.runCommand ?? "",
  };
}

/** Custom figures that are not the project's own. */
const differs = (custom: ProjectResources | undefined, project: Project) =>
  custom !== undefined &&
  (custom.cpus !== project.cpus ||
    custom.memoryBytes !== project.memoryBytes ||
    custom.diskBytes !== project.diskBytes);

function sameVariables(
  left: Record<string, string>,
  right: Record<string, string>,
): boolean {
  const keys = Object.keys(left);
  return (
    keys.length === Object.keys(right).length &&
    keys.every((key) => left[key] === right[key])
  );
}

/**
 * The PATCH body: only what differs from the project. Undefined when nothing
 * changed or when the result is not valid.
 */
export function updateBody(
  project: Project,
  draft: SettingsDraft,
): UpdateProject | undefined {
  const patch: Record<string, unknown> = {};
  if (draft.name !== project.name) patch.name = draft.name;
  const resources = resourcesBody(draft.resources);
  if (!resources) return undefined;
  if (resources.size !== project.size || differs(resources.custom, project)) {
    Object.assign(patch, resources);
  }
  if (draft.idleMinutes !== project.idleMinutes) {
    patch.idleMinutes = draft.idleMinutes;
  }
  if (draft.localNetwork !== project.localNetwork) {
    patch.localNetwork = draft.localNetwork;
  }
  if (!sameVariables(draft.variables, project.variables)) {
    patch.variables = draft.variables;
  }
  const credential = draft.credential.trim();
  if (credential !== (project.source.credential ?? "")) {
    patch.credential = credential === "" ? null : credential;
  }
  const runCommand = draft.runCommand.trim();
  if (runCommand !== (project.runCommand ?? "")) {
    patch.runCommand = runCommand === "" ? null : runCommand;
  }
  const parsed = updateProjectSchema.safeParse(patch);
  return parsed.success ? parsed.data : undefined;
}

export type CardAction = "settings" | "archive" | "restore" | "delete";

/** The entries of a card's menu: an archived project can only come back or go. */
export function cardActions(state: Project["state"]): CardAction[] {
  return state === "archived"
    ? ["restore", "delete"]
    : ["settings", "archive", "delete"];
}

/** Deleting asks for the exact name of the project. */
export const deleteConfirmed = (project: Project, typed: string): boolean =>
  typed === project.name;
