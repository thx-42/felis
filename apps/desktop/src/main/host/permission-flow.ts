import type { GuideState } from "../../host-api.ts";

type Kind = GuideState["kind"];
const required = ["accessibility", "screen"] as const;

type Steps = {
  granted(kind: Kind): boolean;
  enlist(kind: Kind): Promise<void>;
  settings(kind: Kind): Promise<void>;
  show(kind: Kind): () => void;
  hide(): void;
  refresh(): void;
};

/** One owner for the window and timers, including while macOS is prompting. */
export class PermissionFlow {
  readonly #steps: Steps;
  #active: AbortController | undefined;

  constructor(steps: Steps) {
    this.#steps = steps;
  }

  close(): void {
    this.#active?.abort();
    this.#active = undefined;
    this.#steps.hide();
  }

  async run(deadline: number, manual?: Kind): Promise<boolean> {
    this.close();
    if (Date.now() >= deadline) return false;
    const controller = new AbortController();
    this.#active = controller;
    const { signal } = controller;
    const timeout = setTimeout(() => controller.abort(), deadline - Date.now());
    const cancelled = new Promise<false>((resolve) => {
      signal.addEventListener("abort", () => resolve(false), { once: true });
    });
    try {
      for (const kind of manual ? [manual] : required) {
        if (!manual && this.#steps.granted(kind)) continue;
        if (
          !(await Promise.race([this.#step(kind, signal), cancelled])) ||
          signal.aborted
        )
          return false;
        this.#steps.hide();
        this.#steps.refresh();
      }
      return (
        Date.now() < deadline &&
        !signal.aborted &&
        (manual
          ? this.#steps.granted(manual)
          : required.every(this.#steps.granted))
      );
    } finally {
      clearTimeout(timeout);
      if (this.#active === controller) this.close();
    }
  }

  async #step(kind: Kind, signal: AbortSignal): Promise<boolean> {
    const steps = this.#steps;
    await steps.enlist(kind);
    if (signal.aborted) return false;
    await steps.settings(kind);
    if (signal.aborted) return false;
    if (steps.granted(kind)) return true;
    const done = steps.show(kind);
    return new Promise((resolve) => {
      let timer: NodeJS.Timeout;
      const check = () => {
        if (!steps.granted(kind)) {
          timer = setTimeout(check, 1000);
          return;
        }
        done();
        timer = setTimeout(() => resolve(true), 2500);
      };
      timer = setTimeout(check, 1000);
      signal.addEventListener(
        "abort",
        () => {
          clearTimeout(timer);
          resolve(false);
        },
        { once: true },
      );
    });
  }
}
