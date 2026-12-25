import i18next from "i18next";
import type { Failure, LauncherApi } from "../launcher-api.ts";
import { byId, status } from "./launcher-screens.ts";
import { pointed } from "./launcher-views.ts";

/** The address is looked for once the person stops typing. */
const typingMs = 800;

let busy = false;
let typing: ReturnType<typeof setTimeout> | undefined;
let probes = 0;

/** One request at a time: a second click must not start a second sign-in. */
export async function once(run: () => Promise<void>): Promise<void> {
  if (busy) return;
  busy = true;
  try {
    await run();
  } finally {
    busy = false;
  }
}

/** What is being looked for no longer matters. */
export function forgetTyping(): void {
  clearTimeout(typing);
  probes++;
}

export function resetHome(canGoBack: boolean): void {
  pointed.found = false;
  delete pointed.side;
  status("address-status", "");
  status("local-status", "");
  byId("home-back").hidden = !canGoBack;
}

function found(yes: boolean): void {
  pointed.found = yes;
  status("address-status", yes ? i18next.t("home.found") : "", yes ? "ok" : "");
}

/** The house lights up when a felis answers at the address being typed. */
async function look(api: LauncherApi, typed: string): Promise<void> {
  if (!/^(https?:\/\/)?(\[|[\w-]+[.:])[\w.:\]-]+\/?$/i.test(typed)) return;
  const turn = ++probes;
  status("address-status", i18next.t("home.looking"));
  const probed = await api.probe(typed);
  if (turn === probes) found("origin" in probed);
}

type Home = {
  /** This computer already has its own felis. */
  mine: boolean;
  back: () => void;
  failed: (failure: Failure) => void;
  chosen: (host: string) => void;
};

async function submit(
  api: LauncherApi,
  typed: string,
  { failed, chosen }: Home,
): Promise<void> {
  forgetTyping();
  const turn = probes;
  status("address-status", i18next.t("home.looking"));
  const probed = await api.probe(typed);
  if (turn !== probes) return;
  if ("failure" in probed) {
    pointed.found = false;
    failed(probed.failure);
    return;
  }
  found(true);
  chosen(new URL(probed.origin).host);
  await api.signIn(probed.origin);
}

/** Where felis lives: on this computer, or at an address. */
export function wireHome(api: LauncherApi, home: Home): void {
  const input = byId<HTMLInputElement>("address-input");
  input.placeholder = i18next.t("home.placeholder");
  input.setAttribute("aria-label", i18next.t("home.address"));
  byId("address-form").addEventListener("submit", (event) => {
    event.preventDefault();
    void once(() => submit(api, input.value, home));
  });
  input.addEventListener("input", () => {
    forgetTyping();
    found(false);
    typing = setTimeout(() => void look(api, input.value.trim()), typingMs);
  });
  for (const half of document.querySelectorAll<HTMLElement>("[data-side]")) {
    const point = () => {
      pointed.side = half.dataset.side === "here" ? "here" : "away";
    };
    half.addEventListener("pointerenter", point);
    half.addEventListener("focusin", point);
  }
  const local = byId("local");
  local.textContent = i18next.t(home.mine ? "home.enter" : "home.install");
  local.addEventListener("click", () => void once(api.useLocal));
  byId("install").addEventListener("click", () => void api.openInstallGuide());
  byId("home-back").addEventListener("click", home.back);
}
