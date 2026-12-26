import {
  type Machine,
  type Project,
  projectSizes,
  type VmAccount,
} from "@felis/shared";
import { expect, test } from "vitest";
import {
  cardActions,
  deleteConfirmed,
  filterProjects,
  machineChoices,
  type ProjectDraft,
  projectBody,
  settingsDraftOf,
  updateBody,
} from "./project-form.ts";
import { resourcesDraftOf } from "./resources.ts";

const draft: ProjectDraft = {
  name: "kumo-web",
  source: "empty",
  starter: "none",
  url: "",
  credential: "",
  machineId: "local",
  vmKeyRef: "",
  resources: resourcesDraftOf("medium"),
  idleMinutes: 60,
};

const project = (name: string, state: Project["state"]) =>
  ({ name, state }) as Project;

test("the filters keep running, starting or archived projects", () => {
  const all = [
    project("a", "running"),
    project("b", "starting"),
    project("c", "stopped"),
    project("d", "archived"),
  ];
  expect(filterProjects(all, "all")).toHaveLength(4);
  expect(filterProjects(all, "running").map((p) => p.name)).toEqual(["a", "b"]);
  expect(filterProjects(all, "archived").map((p) => p.name)).toEqual(["d"]);
});

test("builds the body of an empty project and of a clone", () => {
  expect(projectBody(draft)).toEqual({
    name: "kumo-web",
    machineId: "local",
    source: { kind: "empty" },
    size: "medium",
    idleMinutes: 60,
  });
  expect(
    projectBody({
      ...draft,
      source: "clone",
      url: " https://github.com/teo/kumo-web ",
      credential: "{{vault:github-teo}}",
      idleMinutes: null,
    }),
  ).toMatchObject({
    source: {
      kind: "clone",
      url: "https://github.com/teo/kumo-web",
      credential: "{{vault:github-teo}}",
    },
    idleMinutes: null,
  });
});

test("refuses a bad name, a clone without URL and a plain secret", () => {
  expect(projectBody({ ...draft, name: "Kumo Web" })).toBeUndefined();
  expect(projectBody({ ...draft, source: "clone" })).toBeUndefined();
  expect(
    projectBody({
      ...draft,
      source: "clone",
      url: "https://github.com/teo/kumo-web",
      credential: "ghp_secret",
    }),
  ).toBeUndefined();
});

test("offers this server alone when no machine is listed", () => {
  expect(machineChoices([])).toEqual([
    { id: "local", kind: "local", name: "", online: true },
  ]);
});

test("offers boat accounts, never a boat project's own VM", () => {
  const machines = [
    { id: "m1", kind: "ssh", name: "nas", state: "online", vmKind: null },
    { id: "m2", kind: "ssh", name: "kumo", state: "online", vmKind: "boat" },
  ] as Machine[];
  const accounts = [
    { id: "a1", kind: "boat", name: "Studio" },
    { id: "a2", kind: "hetzner", name: "Perso" },
  ] as VmAccount[];
  const choices = machineChoices(machines, accounts);
  expect(choices.map((choice) => choice.id)).toEqual(["m1", "boat:a1"]);
  const vm = { ...draft, machineId: "boat:a1" };
  expect(projectBody(vm)).toBeUndefined();
  expect(projectBody({ ...vm, vmKeyRef: "{{vault:boat-ssh}}" })).toMatchObject({
    vm: { accountId: "a1", keyRef: "{{vault:boat-ssh}}" },
  });
  expect(
    projectBody({ ...vm, vmKeyRef: "{{vault:boat-ssh}}" }),
  ).not.toHaveProperty("machineId");
});

const existing = {
  name: "kumo-web",
  size: "medium",
  ...projectSizes.medium,
  idleMinutes: 60,
  localNetwork: false,
  variables: { API_KEY: "{{vault:api-key}}" },
  source: { kind: "empty" },
} as unknown as Project;

test("the update body holds only what changed", () => {
  const same = settingsDraftOf(existing);
  expect(updateBody(existing, same)).toBeUndefined();
  expect(
    updateBody(existing, { ...same, resources: resourcesDraftOf("large") }),
  ).toEqual({ size: "large" });
  expect(
    updateBody(existing, { ...same, idleMinutes: null, localNetwork: true }),
  ).toEqual({ idleMinutes: null, localNetwork: true });
  expect(
    updateBody(existing, {
      ...same,
      variables: { ...same.variables, TOKEN: "{{vault:token}}" },
    }),
  ).toEqual({
    variables: { API_KEY: "{{vault:api-key}}", TOKEN: "{{vault:token}}" },
  });
});

test("the Git key is set, kept or taken away by null", () => {
  const same = settingsDraftOf(existing);
  const keyed = {
    ...existing,
    source: { kind: "empty", credential: "{{vault:github}}" },
  } as Project;
  expect(
    updateBody(existing, { ...same, credential: " {{vault:github}} " }),
  ).toEqual({ credential: "{{vault:github}}" });
  expect(updateBody(keyed, settingsDraftOf(keyed))).toBeUndefined();
  expect(updateBody(keyed, { ...same, credential: "" })).toEqual({
    credential: null,
  });
  expect(
    updateBody(existing, { ...same, credential: "ghp_plain" }),
  ).toBeUndefined();
});

test("the run command is set, or emptied back to the detected one", () => {
  const same = settingsDraftOf(existing);
  const own = { ...existing, runCommand: "pnpm dev" } as Project;
  expect(updateBody(existing, { ...same, runCommand: " pnpm dev " })).toEqual({
    runCommand: "pnpm dev",
  });
  expect(updateBody(own, settingsDraftOf(own))).toBeUndefined();
  expect(updateBody(own, { ...same, runCommand: "  " })).toEqual({
    runCommand: null,
  });
});

test("an invalid change gives no body", () => {
  const same = settingsDraftOf(existing);
  expect(updateBody(existing, { ...same, name: "Bad Name" })).toBeUndefined();
  expect(
    updateBody(existing, { ...same, variables: { TOKEN: "plain-secret" } }),
  ).toBeUndefined();
});

test("an archived card offers only restore and delete", () => {
  expect(cardActions("archived")).toEqual(["restore", "delete"]);
  expect(cardActions("running")).toEqual(["settings", "archive", "delete"]);
});

test("deleting needs the exact name", () => {
  const kumo = project("kumo-web", "stopped");
  expect(deleteConfirmed(kumo, "kumo-web")).toBe(true);
  expect(deleteConfirmed(kumo, "kumo-we")).toBe(false);
  expect(deleteConfirmed(kumo, "Kumo-web")).toBe(false);
  expect(deleteConfirmed(kumo, "")).toBe(false);
});

test("a blank project may name its language, and « none » leaves the source bare", () => {
  expect(projectBody({ ...draft, starter: "rust" })?.source).toEqual({
    kind: "empty",
    starter: "rust",
  });
  expect(projectBody(draft)?.source).toEqual({ kind: "empty" });
});
