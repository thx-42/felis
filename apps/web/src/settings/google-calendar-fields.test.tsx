// @vitest-environment happy-dom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, expect, test } from "vitest";
import {
  GoogleCalendarFields,
  type GoogleValues,
} from "./google-calendar-fields.tsx";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const roots: Root[] = [];
afterEach(async () => {
  await act(async () => {
    for (const root of roots.splice(0)) root.unmount();
  });
});

const values = (overrides: Partial<GoogleValues> = {}): GoogleValues => ({
  user: "",
  calendar: "",
  clientId: "",
  clientSecret: "",
  ...overrides,
});

async function show(
  entries: GoogleValues,
  service?: "gmail",
): Promise<HTMLElement> {
  const container = document.createElement("div");
  const root = createRoot(container);
  roots.push(root);
  await act(async () => {
    root.render(
      <GoogleCalendarFields
        {...(service && { service })}
        values={entries}
        saving={false}
        onChange={() => undefined}
      />,
    );
  });
  return container;
}

function connectButton(root: HTMLElement): HTMLButtonElement {
  const button = [...root.querySelectorAll("button")].find(
    (entry) => entry.textContent === "Se connecter avec Google",
  );
  expect(button).toBeDefined();
  return button as HTMLButtonElement;
}

test("shows the redirect address to paste in Google's console", async () => {
  const root = await show(values());
  expect(root.querySelector("code")?.textContent).toBe(
    `${window.location.origin}/api/google-calendar/callback`,
  );
});

test("cannot connect without the OAuth client's id and secret", async () => {
  const missingId = await show(
    values({ user: "teo@gmail.com", clientSecret: "secret" }),
  );
  expect(connectButton(missingId).disabled).toBe(true);

  const missingSecret = await show(
    values({ user: "teo@gmail.com", clientId: "id" }),
  );
  expect(connectButton(missingSecret).disabled).toBe(true);

  const complete = await show(
    values({ user: "teo@gmail.com", clientId: "id", clientSecret: "secret" }),
  );
  expect(connectButton(complete).disabled).toBe(false);
});

test("a Gmail sign-in asks for no calendar name and mentions the Gmail API", async () => {
  const root = await show(values(), "gmail");
  expect(root.textContent).not.toContain("Nom du calendrier");
  expect(root.textContent).toContain("API Gmail");
});
