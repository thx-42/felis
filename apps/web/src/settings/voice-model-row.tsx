import type { VoiceState } from "@felis/shared";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import { Button } from "../ui/button.tsx";
import { Select } from "../ui/select.tsx";

const mebibyte = 1024 ** 2;

/** Sizes as macOS shows them: 670 000 000 bytes read as "639 Mo". */
export function megabytes(bytes: number): number {
  return Math.round(bytes / mebibyte);
}

function percentOf(done: number, total: number): number {
  if (total <= 0) return 0;
  return Math.min(100, Math.max(0, Math.round((done / total) * 100)));
}

function Progress({ done, total }: { done: number; total: number }) {
  const percent = percentOf(done, total);
  return (
    <div className="flex w-32 flex-col gap-1.5">
      <div
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="bar accent"
      >
        <i style={{ width: `${percent}%` }} />
      </div>
      <span className="mono text-ink-2 text-xs">{percent} %</span>
    </div>
  );
}

/** Install, follow, remove or retry a model of this Mac (D-197, D-200). */
export function ModelControls({
  state,
  busy,
  onInstall,
  onRemove,
}: {
  state: VoiceState | undefined;
  busy: boolean;
  onInstall: () => void;
  onRemove: () => void;
}) {
  const { t } = useTranslation("settings");
  if (state === undefined) return null;
  if (state.state === "installing") {
    return (
      <div className="flex items-center gap-3">
        <Progress done={state.done} total={state.total} />
        <Button size="sm" variant="ghost" onClick={onRemove} disabled={busy}>
          {t("voice.model.cancel")}
        </Button>
      </div>
    );
  }
  if (state.state === "installed") {
    return (
      <div className="flex items-center gap-2">
        <span className="chip text-ok">
          <i aria-hidden="true" className="dot" />
          {t("voice.model.installed")}
        </span>
        <Button size="sm" variant="ghost" onClick={onRemove} disabled={busy}>
          {t("voice.model.remove")}
        </Button>
      </div>
    );
  }
  if (state.state === "failed") {
    return (
      <div className="flex flex-col items-end gap-1.5">
        <p role="alert" className="text-danger text-xs">
          {t(`voice.model.failed.${state.reason}`)}
        </p>
        <Button size="sm" onClick={onInstall} disabled={busy}>
          {t("voice.model.retry")}
        </Button>
      </div>
    );
  }
  return (
    <Button size="sm" onClick={onInstall} disabled={busy}>
      {t("voice.model.install")}
    </Button>
  );
}

/** One engine to choose: a radio, its name and line, and what goes on the right. */
export function EngineRow({
  group,
  name,
  description,
  chosen,
  disabled,
  onChoose,
  aside,
  children,
}: {
  group: string;
  name: string;
  description: string;
  chosen: boolean;
  disabled: boolean;
  onChoose: () => void;
  aside?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex flex-col gap-2 border-line border-t px-3.5 py-3 first:border-t-0",
        chosen && "bg-hover",
      )}
    >
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex min-w-0 flex-1 items-center gap-3 text-sm">
          <input
            type="radio"
            name={group}
            checked={chosen}
            disabled={disabled}
            onChange={onChoose}
            className="accent-accent"
          />
          <span className="flex min-w-0 flex-col">
            <span className="font-medium">{name}</span>
            <span className="t3 text-xs">{description}</span>
          </span>
        </label>
        {aside}
      </div>
      {children}
    </div>
  );
}

/** A labelled select inside an engine row. */
export function EngineSelect({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: readonly { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  return (
    <div className="flex items-center gap-3 pl-7 text-sm">
      <span className="t3 w-16 flex-none">{label}</span>
      <Select
        label={label}
        value={value}
        options={options.map((option) => ({
          id: option.value,
          label: option.label,
        }))}
        onChange={onChange}
        className="flex-1"
      />
    </div>
  );
}
