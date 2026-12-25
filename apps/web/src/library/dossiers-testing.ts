import {
  type DossierReport,
  defaultForThem,
  type Me,
  type RoleBook,
  type Sidebar,
} from "@felis/shared";
import { act } from "react";
import { vi } from "vitest";

export const report: DossierReport = {
  dossiers: [
    {
      id: "dossier:1",
      issuer: "MK BAT",
      reference: "DEV-2021-42",
      events: [
        {
          id: "e1",
          kind: "quote",
          date: "2021-03-01",
          issuer: "MK BAT",
          reference: "DEV-2021-42",
          amountMinor: 1000000,
          currency: "EUR",
          evidence:
            "Devis du 01/03/2021 MK BAT DEV-2021-42 total 10 000,00 EUR",
          confidence: 90,
          path: "documents/devis.pdf",
          confirmed: true,
        },
        {
          id: "e2",
          kind: "invoice",
          date: "2021-04-10",
          issuer: "MK BAT",
          reference: "FA-1",
          amountMinor: 500000,
          currency: "EUR",
          evidence: "Facture FA-1 du 10/04/2021 MK BAT 5 000,00 EUR",
          confidence: 70,
          path: "sources/abc/facture.pdf",
          confirmed: false,
        },
      ],
      balances: [
        {
          currency: "EUR",
          invoiced: 500000,
          credited: 0,
          paid: 0,
          balance: 500000,
        },
      ],
    },
    {
      id: "dossier:2",
      issuer: "EDF",
      reference: "FACT-9",
      events: [
        {
          id: "e3",
          kind: "invoice",
          date: "2026-03-02",
          issuer: "EDF",
          reference: "FACT-9",
          amountMinor: 8000,
          currency: "EUR",
          evidence: "Facture EDF FACT-9 du 02/03/2026 80,00 EUR",
          confidence: 100,
          path: "documents/edf.pdf",
          confirmed: true,
        },
      ],
      balances: [
        {
          currency: "EUR",
          invoiced: 8000,
          credited: 0,
          paid: 8000,
          balance: 0,
        },
      ],
    },
  ],
  metrics: [
    {
      from: "2026-03-01",
      to: "2026-03-31",
      count: 2,
      open: 1,
      missing: 0,
      medianDays: 6,
      p90Days: 14,
    },
  ],
  anomalies: [
    { dossierId: "dossier:1", kind: "missingReceipt", eventIds: ["e1"] },
  ],
};

const me: Me = {
  user: {
    id: "u1",
    handle: "teo",
    displayName: "Teo",
    description: null,
    avatarUrl: null,
    bannerUrl: null,
    appearance: null,
  },
  workspaces: [],
};

const sidebar: Sidebar = {
  categories: [],
  rooms: [],
  members: [{ id: "m1", kind: "human", handle: "teo", displayName: "Teo" }],
};

function book(manager: boolean): RoleBook {
  return {
    roles: [
      {
        id: "r1",
        name: "Admin",
        color: "blue",
        team: false,
        locked: false,
        chiefMemberId: null,
        rights: {
          workspace: manager,
          agents: manager,
          roles: manager,
          rooms: manager,
        },
        chiefMay: { create: "ask", update: "ask", delete: "ask" },
        forThem: defaultForThem,
        memberIds: ["m1"],
      },
    ],
    members: [{ id: "m1", owner: false, agent: false }],
  };
}

export type Call = { method: string; url: string; body?: unknown };

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json" },
  });
}

export function stub(canManage: boolean): Call[] {
  const calls: Call[] = [];
  vi.stubGlobal("fetch", async (input: string, init?: RequestInit) => {
    const url = new URL(input, "http://felis.test");
    const method = init?.method ?? "GET";
    const body =
      typeof init?.body === "string" ? JSON.parse(init.body) : undefined;
    calls.push({
      method,
      url: url.pathname,
      ...(body === undefined ? {} : { body }),
    });
    if (url.pathname === "/api/me") return json(me);
    if (url.pathname === "/api/workspaces/ws/roles")
      return json(book(canManage));
    if (url.pathname === "/api/workspaces/ws/sidebar") return json(sidebar);
    if (url.pathname === "/api/workspaces/ws/library/dossiers")
      return json(report);
    if (
      url.pathname.startsWith("/api/workspaces/ws/library/dossiers/") &&
      method === "PUT"
    )
      return new Response(null, { status: 204 });
    return json({ code: "NOT_FOUND", message: "not found" }, 404);
  });
  return calls;
}

export async function fill(
  input: HTMLInputElement,
  value: string,
): Promise<void> {
  const setter = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value",
  )?.set;
  await act(async () => {
    setter?.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

export const button = (root: HTMLElement, text: string) =>
  [...root.querySelectorAll<HTMLButtonElement>("button")].find(
    (one) => one.textContent === text,
  );

export const money = (minor: number) =>
  new Intl.NumberFormat("fr", {
    style: "currency",
    currency: "EUR",
    trailingZeroDisplay: "stripIfInteger",
  }).format(minor / 100);
