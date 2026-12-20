// @vitest-environment happy-dom
import type { GatewayPairing } from "@felis/shared";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, test, vi } from "vitest";
import { PairingLink } from "./pairing-code.tsx";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

afterEach(() => {
  document.body.replaceChildren();
  vi.useRealTimers();
});

function pairing(expiresAt: number): GatewayPairing {
  return { code: "ABC-1234", expiresAt, connectionId: "c1" };
}

test("the pairing code counts down from the server deadline and ends expired", () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-20T12:00:00Z"));
  const root = createRoot(
    document.body.appendChild(document.createElement("div")),
  );
  act(() =>
    root.render(
      <PairingLink
        pairing={pairing(Date.now() + 65_000)}
        pending={false}
        error={undefined}
        who="ton bot"
      />,
    ),
  );
  expect(document.body.textContent).toContain("ABC-1234");
  expect(document.body.textContent).toContain("Valable 1:05");
  expect(document.body.textContent).not.toContain("10:");

  act(() => vi.advanceTimersByTime(1000));
  expect(document.body.textContent).toContain("Valable 1:04");

  act(() => vi.advanceTimersByTime(64_000));
  expect(document.body.textContent).toContain("Code expiré");
  expect(document.body.textContent).not.toContain("ABC-1234");
  expect(document.body.textContent).not.toContain("En attente du message");
  act(() => root.unmount());
});
