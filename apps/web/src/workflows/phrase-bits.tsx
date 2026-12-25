import {
  type CSSProperties,
  type MouseEvent,
  type ReactNode,
  useEffect,
  useState,
} from "react";
import { skin } from "../kit/hue.ts";
import { cn } from "../lib/cn.ts";
import type { StepState } from "./flow-model.ts";

export type PhraseChoice = {
  id: string;
  label: ReactNode;
  current: boolean;
  onPick: () => void;
};

export type PhraseInput = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  applyLabel: string;
  applyDisabled?: boolean;
  onApply: () => void;
};

export type PhrasePanel = {
  question: string;
  choices?: readonly PhraseChoice[];
  input?: PhraseInput;
};

export function PhraseWord({
  on,
  hue,
  state,
  onClick,
  children,
}: {
  on: boolean;
  hue: number;
  state?: StepState | undefined;
  onClick: (event: MouseEvent<HTMLButtonElement>) => void;
  children?: ReactNode;
}) {
  const lit = state === "done" || state === "running";
  const off = state === "skipped" || state === "failed";
  return (
    <button
      type="button"
      aria-expanded={on}
      className={cn(
        "m-wd",
        on && "m-on",
        lit && "m-lit2",
        off && "m-off",
        state === "failed" && "wf-fail",
      )}
      style={skin({ h: hue })}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

function PanelBody({ panel }: { panel: PhrasePanel }) {
  const { input } = panel;
  return (
    <>
      <p>{panel.question}</p>
      {input === undefined ? null : (
        <form
          className="wf-cron"
          onSubmit={(event) => {
            event.preventDefault();
            input.onApply();
          }}
        >
          <input
            className="m-fld"
            aria-label={input.label}
            value={input.value}
            onChange={(event) => input.onChange(event.target.value)}
            autoComplete="off"
          />
          <button
            type="submit"
            className="m-bt m-sm"
            disabled={input.applyDisabled}
          >
            {input.applyLabel}
          </button>
        </form>
      )}
      {panel.choices === undefined || panel.choices.length === 0 ? null : (
        <div className="m-chs">
          {panel.choices.map((choice) => (
            <button
              key={choice.id}
              type="button"
              className={cn(choice.current && "m-on")}
              aria-pressed={choice.current}
              onClick={choice.onPick}
            >
              {choice.label}
            </button>
          ))}
        </div>
      )}
    </>
  );
}

/** The question over the words of a phrase, in a floating bubble or under it in a form. */
export function WordPanel({
  panel,
  variant,
  left,
  top,
}: {
  panel: PhrasePanel;
  variant: "bubble" | "form";
  left: number;
  top: number;
}) {
  if (variant === "bubble") {
    const style: CSSProperties = { left, top };
    return (
      <div
        className="m-bul wf-bul"
        role="dialog"
        aria-label={panel.question}
        style={style}
      >
        <PanelBody panel={panel} />
      </div>
    );
  }
  return (
    <div className="m-rwb wf-panel">
      <PanelBody panel={panel} />
    </div>
  );
}

/** Which word is open, and where its bubble sits under the phrase. */
export function useOpenWord(variant: "bubble" | "form") {
  const [open, setOpen] = useState<string>();
  const [at, setAt] = useState({ left: 8, top: 0 });
  useEffect(() => {
    if (open === undefined) return;
    const close = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(undefined);
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [open]);
  const toggle = (key: string) => (event: MouseEvent<HTMLButtonElement>) => {
    if (open === key) {
      setOpen(undefined);
      return;
    }
    setOpen(key);
    if (variant !== "bubble") return;
    const host = event.currentTarget.closest<HTMLElement>(".wf-phrase-wrap");
    if (host === null) return;
    const frame = host.getBoundingClientRect();
    const box = event.currentTarget.getBoundingClientRect();
    const left = Math.min(
      Math.max(8, box.left - frame.left),
      Math.max(8, frame.width - 360),
    );
    setAt({ left, top: box.bottom - frame.top + 10 });
  };
  return { open, setOpen, at, toggle };
}
