// @vitest-environment happy-dom

import type { SaveSensor } from "@felis/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test } from "vitest";
import { SensorForm } from "./sensor-form.tsx";
import { toSave, type Values } from "./sensor-values.ts";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const roots: ReturnType<typeof createRoot>[] = [];

afterEach(() => {
  act(() => {
    for (const root of roots.splice(0)) root.unmount();
  });
  document.body.replaceChildren();
});

function imapValues(overrides: Partial<Values> = {}): Values {
  return {
    name: "Boîte",
    host: "imap.example.test",
    user: "teo@example.test",
    password: "secret",
    url: "",
    calendar: "",
    clientId: "",
    clientSecret: "",
    smtpHost: "",
    smtpPort: "465",
    smtpSecure: true,
    ...overrides,
  };
}

test("an IMAP account saves its SMTP server only when one is filled", () => {
  const without = toSave("imap", imapValues());
  expect(without.config).not.toHaveProperty("smtp");
  const withSmtp = toSave(
    "imap",
    imapValues({
      smtpHost: "smtp.example.test",
      smtpPort: "587",
      smtpSecure: false,
    }),
  );
  expect(withSmtp.config).toMatchObject({
    kind: "imap",
    smtp: { host: "smtp.example.test", port: 587, secure: false },
  });
  expect(
    toSave("imap", imapValues({ smtpHost: "smtp.example.test", smtpPort: "" }))
      .config,
  ).toMatchObject({ smtp: { port: 465 } });
});

test("the IMAP form's SMTP fields are saved on submit", async () => {
  let saved: SaveSensor | undefined;
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  const container = document.createElement("div");
  document.body.append(container);
  const root = createRoot(container);
  roots.push(root);
  await act(async () => {
    root.render(
      <QueryClientProvider client={client}>
        <SensorForm
          workspaceId="w1"
          saving={false}
          initialKind="imap"
          onSave={(data) => {
            saved = data;
          }}
        />
      </QueryClientProvider>,
    );
  });
  const field = (label: string) =>
    [...container.querySelectorAll("label")]
      .find((entry) => entry.querySelector(".label")?.textContent === label)
      ?.querySelector("input");
  const setValue = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value",
  )?.set;
  const fill = async (label: string, value: string) => {
    const input = field(label);
    expect(input).not.toBeNull();
    if (!input) return;
    await act(async () => {
      setValue?.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  };
  await fill("Nom", "Boîte");
  await fill("Serveur IMAP", "imap.example.test");
  await fill("Identifiant", "teo@example.test");
  await fill("Mot de passe", "secret");
  expect(container.textContent).toContain("Envoi (SMTP)");
  await fill("Serveur SMTP", "smtp.example.test");
  await fill("Port", "587");
  const form = container.querySelector("form");
  expect(form).not.toBeNull();
  await act(async () => {
    form?.dispatchEvent(
      new Event("submit", { bubbles: true, cancelable: true }),
    );
  });
  expect(saved).toMatchObject({
    name: "Boîte",
    config: {
      kind: "imap",
      host: "imap.example.test",
      smtp: { host: "smtp.example.test", port: 587, secure: true },
    },
  });
});
