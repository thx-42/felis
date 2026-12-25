// @vitest-environment happy-dom
import { defaultForThem, type Role, type UpdateRole } from "@felis/shared";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { RoleForThem } from "./role-phrase.tsx";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const roots: ReturnType<typeof createRoot>[] = [];

afterEach(() => {
  act(() => {
    for (const root of roots.splice(0)) root.unmount();
  });
  document.body.replaceChildren();
});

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
) {
  const root = document.createElement("div");
  document.body.append(root);
  act(() => {
    const instance = createRoot(root);
    roots.push(instance);
    instance.render(
      <RoleForThem role={role} disabled={disabled} onChange={onChange} />,
    );
  });
  return root;
}

const press = (button: Element | null | undefined) =>
  act(() => (button as HTMLButtonElement | null)?.click());

/** Opens a word of the sentence and gives its choices. */
function choices(root: HTMLElement, label: string): HTMLButtonElement[] {
  press(root.querySelector(`button[aria-label^="${label} :"]`));
  return [
    ...root.querySelectorAll<HTMLButtonElement>(
      `fieldset[aria-label="${label}"] button`,
    ),
  ];
}
const texts = (list: HTMLButtonElement[]) => list.map((b) => b.textContent);

test("pay is never yes and talk is never ask", () => {
  const root = show();
  expect(texts(choices(root, "Payer ou acheter"))).toEqual([
    "avec un accord",
    "jamais",
  ]);
  expect(texts(choices(root, "Discuter avec les agents"))).toEqual([
    "librement",
    "jamais",
  ]);
});

test("a word of the full sentence sends its change", () => {
  const onChange = vi.fn();
  const root = show(onChange);
  press(root.querySelector(".m-lnk"));
  press(
    choices(root, "Chercher sur internet").find(
      (one) => one.textContent === "jamais",
    ),
  );
  expect(onChange).toHaveBeenCalledWith({ forThem: { web: "n" } });
  press(choices(root, "Quand il faut demander")[1]);
  expect(onChange).toHaveBeenCalledWith({ forThem: { decide: "all" } });
});

test("disabled, no word opens", () => {
  const root = show(vi.fn(), true);
  expect(choices(root, "Payer ou acheter")).toEqual([]);
});
