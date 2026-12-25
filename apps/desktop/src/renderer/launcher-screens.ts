import i18next from "i18next";
import type { DeviceCodeShown, LauncherState } from "../launcher-api.ts";

export function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (element === null) throw new Error(`This page has no #${id}`);
  return element as T;
}

/** Fills every `data-t` element with its translation. */
export function translatePage(locale: string): void {
  document.documentElement.lang = locale;
  for (const element of document.querySelectorAll<HTMLElement>("[data-t]")) {
    const text = i18next.t(element.dataset.t ?? "");
    if (element.tagName === "H1") title(element, text);
    else element.textContent = text;
  }
}

/** A title whose words come up one after the other. */
export function title(element: HTMLElement, text: string): void {
  element.replaceChildren(
    ...text.split(/ (?![?!:])/).flatMap((word, index) => {
      const span = document.createElement("span");
      span.className = "word";
      span.style.animationDelay = `${100 + index * 45}ms`;
      span.textContent = word;
      return index === 0 ? [span] : [" ", span];
    }),
  );
}

const screens = [
  "waking",
  "home",
  "village",
  "building",
  "code",
  "offline",
] as const;
export type Screen = (typeof screens)[number];

/** Shows one screen, or none to leave only the landscape. */
export function show(screen: Screen | undefined): void {
  for (const id of screens) {
    const element = byId(id);
    element.classList.toggle("enter", id === screen);
    element.hidden = id !== screen;
  }
}

export function status(
  id: string,
  text: string,
  kind: "" | "ok" | "bad" = "",
): void {
  const element = byId(id);
  element.textContent = text;
  element.classList.toggle("ok", kind === "ok");
  element.classList.toggle("bad", kind === "bad");
}

type Known = LauncherState["recent"][number];

/** One button per known felis, then one to add another. */
export function showHouses(
  known: Known[],
  on: {
    choose: (item: Known) => void;
    add: () => void;
    point: (index: number) => void;
  },
): void {
  const button = (
    index: number,
    name: string,
    detail: string,
    signedIn: boolean | undefined,
    run: () => void,
  ) => {
    const element = document.createElement("button");
    element.type = "button";
    element.className = "rise";
    element.style.animationDelay = `${300 + index * 70}ms`;
    const box = document.createElement("span");
    const title = document.createElement("b");
    title.textContent = name;
    title.title = name;
    const line = document.createElement("small");
    if (signedIn !== undefined) {
      const light = document.createElement("i");
      light.classList.toggle("on", signedIn);
      line.append(light);
    }
    line.append(detail);
    box.append(title, line);
    element.append(box);
    element.addEventListener("click", run);
    element.addEventListener("pointerenter", () => on.point(index));
    element.addEventListener("focus", () => on.point(index));
    return element;
  };
  byId("houses").replaceChildren(
    ...known.map((item, index) =>
      button(
        index,
        item.local ? i18next.t("village.local") : item.host,
        i18next.t(item.signedIn ? "village.signedIn" : "village.signedOut"),
        item.signedIn,
        () => on.choose(item),
      ),
    ),
    button(
      known.length,
      i18next.t("village.add"),
      i18next.t("village.addHint"),
      undefined,
      on.add,
    ),
  );
}

/** Writes the time left into an element each second; returns how to stop. */
export function countdown(
  id: string,
  key: "code.left" | "offline.again",
  end: number,
  onEnd: () => void = () => {},
): () => void {
  const format = new Intl.DurationFormat(i18next.language, { style: "short" });
  const tick = () => {
    const left = Math.max(0, Math.round((end - Date.now()) / 1000));
    const minutes = Math.floor(left / 60);
    const time = format.format({
      ...(minutes > 0 ? { minutes } : {}),
      seconds: left % 60,
    });
    byId(id).textContent = i18next.t(key, { time: time === "" ? "0" : time });
    if (left > 0) return;
    clearInterval(timer);
    onEnd();
  };
  const timer = setInterval(tick, 1000);
  tick();
  return () => clearInterval(timer);
}

/** The code in tiles, `K7QD-X4MR`. */
export function showCode(code: DeviceCodeShown): void {
  byId("code-hint").textContent = i18next.t("code.hint", { host: code.host });
  const clean = code.userCode.replace(/[^A-Z0-9]/gi, "").toUpperCase();
  const tiles = byId("tiles");
  tiles.setAttribute("role", "img");
  tiles.setAttribute("aria-label", code.userCode);
  tiles.replaceChildren(
    ...[...clean].flatMap((letter, index) => {
      const tile = document.createElement("span");
      tile.textContent = letter;
      tile.style.animationDelay = `${250 + index * 60}ms`;
      return index === 4 ? [document.createElement("u"), tile] : [tile];
    }),
  );
}

const megabytes = (bytes: number) => Math.round(bytes / 1024 ** 2);
const blocks = 40;

/** The real progress of the download, in blocks. */
export function showProgress(done: number, total: number): void {
  const bar = byId("progress");
  if (bar.childElementCount === 0) {
    bar.append(
      ...Array.from({ length: blocks }, () => document.createElement("s")),
    );
  }
  bar.hidden = total <= 0;
  const share = total > 0 ? done / total : 0;
  [...bar.children].forEach((block, index) => {
    block.classList.toggle("done", index < share * blocks);
  });
  bar.setAttribute("aria-valuenow", String(Math.round(share * 100)));
  byId("progress-text").textContent =
    total > 0
      ? i18next.t("launch.downloading", {
          done: megabytes(done),
          total: megabytes(total),
        })
      : i18next.t("launch.downloadingNoSize", { done: megabytes(done) });
}
