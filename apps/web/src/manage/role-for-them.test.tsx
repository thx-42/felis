// @vitest-environment happy-dom
import { defaultForThem, type Role, type UpdateRole } from "@felis/shared";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import type { People } from "./queries.ts";
import { RoleForThem } from "./role-for-them.tsx";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const roots: ReturnType<typeof createRoot>[] = [];

afterEach(() => {
  act(() => {
    for (const root of roots.splice(0)) root.unmount();
  });
  document.body.replaceChildren();
});

const people: People = {
  self: "h1",
  members: [{ id: "h1", kind: "human", handle: "leo", displayName: "Léo" }],
  book: { roles: [], members: [{ id: "h1", owner: true, agent: false }] },
  nameOf: (id) => (id === "h1" ? "Léo" : ""),
};

const role: Role = {
  id: "r1",
  name: "Famille",
  color: "green",
  team: false,
  locked: false,
  chiefMemberId: null,
  rights: { workspace: false, agents: false, roles: false, rooms: false },
  chiefMay: { create: "no", update: "no", delete: "no" },
  forThem: defaultForThem,
  memberIds: [],
};

function show(
  onChange: (change: UpdateRole) => void = vi.fn(),
  disabled = false,
): HTMLElement {
  const root = document.createElement("div");
  document.body.append(root);
  act(() => {
    const instance = createRoot(root);
    roots.push(instance);
    instance.render(
      <RoleForThem
        people={people}
        role={role}
        disabled={disabled}
        onChange={onChange}
      />,
    );
  });
  return root;
}

function choices(root: HTMLElement, label: string): HTMLButtonElement[] {
  return [
    ...root.querySelectorAll<HTMLButtonElement>(
      `fieldset[aria-label="${label}"] button`,
    ),
  ];
}

test("pay is never yes and talk is never ask", () => {
  const root = show();
  expect(choices(root, "Payer ou acheter").map((b) => b.textContent)).toEqual([
    "Demander",
    "Non",
  ]);
  expect(
    choices(root, "Discuter avec les agents").map((b) => b.textContent),
  ).toEqual(["Oui", "Non"]);
});

test("choosing no on searching the web sends the change", () => {
  const onChange = vi.fn();
  const root = show(onChange);
  const no = choices(root, "Chercher sur internet").find(
    (button) => button.textContent === "Non",
  );
  expect(no?.getAttribute("aria-pressed")).toBe("false");
  if (no === undefined) return;
  act(() => {
    no.click();
  });
  expect(onChange).toHaveBeenCalledWith({ forThem: { web: "n" } });
});

test("choosing everyone must agree sends decide all", () => {
  const onChange = vi.fn();
  const root = show(onChange);
  const select = root.querySelector<HTMLSelectElement>("select");
  expect(select).not.toBeNull();
  if (select === null) return;
  expect([...select.options].map((option) => option.textContent)).toEqual([
    "la première personne qui répond décide",
    "tout le monde doit être d’accord (un seul refus suffit)",
  ]);
  act(() => {
    select.value = "all";
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
  expect(onChange).toHaveBeenCalledWith({ forThem: { decide: "all" } });
});

test("disabled disables every choice", () => {
  const root = show(vi.fn(), true);
  const buttons = [...root.querySelectorAll<HTMLButtonElement>("button")];
  expect(buttons.length).toBeGreaterThan(0);
  expect(buttons.every((button) => button.disabled)).toBe(true);
  expect(root.querySelector<HTMLSelectElement>("select")?.disabled).toBe(true);
});
