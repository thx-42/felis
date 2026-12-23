import { cn } from "../lib/cn.ts";

/** A line of text with its switch at the end. */
export function SwitchLine({
  label,
  hint,
  on,
  onChange,
}: {
  label: string;
  hint?: string;
  on: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <label className="flex items-center gap-3 text-sm">
      <span className="flex min-w-0 flex-1 flex-col">
        <span>{label}</span>
        {hint === undefined ? null : <span className="t3 text-xs">{hint}</span>}
      </span>
      <input
        type="checkbox"
        role="switch"
        aria-label={label}
        aria-checked={on}
        className="peer sr-only"
        checked={on}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span
        aria-hidden="true"
        className={cn(
          "switch peer-focus-visible:ring-2 peer-focus-visible:ring-accent",
          on && "on",
        )}
      />
    </label>
  );
}
