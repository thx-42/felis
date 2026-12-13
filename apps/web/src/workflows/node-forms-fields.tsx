import type { WorkflowNode, WorkflowNodeType } from "@felis/shared";
import type { FocusEventHandler, JSX } from "react";
import { useRef } from "react";
import { Select } from "../ui/select.tsx";

export type ConfigOf<T extends WorkflowNodeType> = Extract<
  WorkflowNode,
  { type: T }
>["config"];

export type RoomOption = { id: string; name: string };

export type FocusBinding = FocusEventHandler<
  HTMLInputElement | HTMLTextAreaElement
>;

export type RegisterFocus = (apply: (value: string) => void) => FocusBinding;

type FocusedField = {
  element: HTMLInputElement | HTMLTextAreaElement;
  apply: (value: string) => void;
};

/** Remembers the last text field focused, so a chip inserts where the caret is. */
export function useFocusedField(): {
  register: RegisterFocus;
  insert: (reference: string) => void;
} {
  const focused = useRef<FocusedField | undefined>(undefined);

  const register: RegisterFocus = (apply) => (event) => {
    focused.current = { element: event.currentTarget, apply };
  };

  function insert(reference: string): void {
    const field = focused.current;
    if (field === undefined) return;
    const { element } = field;
    // A mode switch can unmount the field that last had focus.
    if (!element.isConnected) return;
    const start = element.selectionStart ?? element.value.length;
    const end = element.selectionEnd ?? start;
    const next =
      element.value.slice(0, start) + reference + element.value.slice(end);
    field.apply(next);
    const caret = start + reference.length;
    requestAnimationFrame(() => {
      element.focus();
      element.setSelectionRange(caret, caret);
    });
  }

  return { register, insert };
}

const labelClass = "grid min-w-0 gap-0.5 text-sm font-semibold";
const inputClass =
  "w-full rounded-sm border border-line bg-bg px-2 py-1 text-sm font-normal focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent";

export function TextField({
  label,
  value,
  onChange,
  onFocus,
  maxLength,
  type = "text",
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  onFocus?: FocusBinding | undefined;
  maxLength?: number | undefined;
  type?: "text" | "url" | "time";
}): JSX.Element {
  return (
    <label className={labelClass}>
      {label}
      <input
        className={inputClass}
        type={type}
        value={value}
        maxLength={maxLength}
        onChange={(event) => onChange(event.target.value)}
        onFocus={onFocus}
      />
    </label>
  );
}

export function TextAreaField({
  label,
  value,
  onChange,
  onFocus,
  rows = 3,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  onFocus?: FocusBinding | undefined;
  rows?: number | undefined;
}): JSX.Element {
  return (
    <label className={labelClass}>
      {label}
      <textarea
        className={inputClass}
        rows={rows}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        onFocus={onFocus}
      />
    </label>
  );
}

export type Choice = { value: string; label: string };

export function SelectField({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: readonly Choice[];
  onChange: (value: string) => void;
}): JSX.Element {
  return (
    <div className={labelClass}>
      {label}
      <Select
        label={label}
        value={value}
        options={options.map((option) => ({
          id: option.value,
          label: option.label,
        }))}
        onChange={onChange}
      />
    </div>
  );
}

function toNumber(text: string): number {
  const value = Number(text);
  return Number.isFinite(value) ? value : 0;
}

export function NumberField({
  label,
  value,
  onChange,
  min,
  max,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  min?: number | undefined;
  max?: number | undefined;
}): JSX.Element {
  return (
    <label className={labelClass}>
      {label}
      <input
        className={inputClass}
        type="number"
        value={Number.isFinite(value) ? value : ""}
        min={min}
        max={max}
        onChange={(event) => onChange(toNumber(event.target.value))}
      />
    </label>
  );
}

export function SwitchField({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}): JSX.Element {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input
        type="checkbox"
        role="switch"
        aria-checked={checked}
        className="accent-accent"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      {label}
    </label>
  );
}

export function Hint({ children }: { children: string }): JSX.Element {
  return <small className="text-xs text-ink-3">{children}</small>;
}

/** A room select, keeping the current room even when it is no longer listed. */
export function roomChoices(
  rooms: readonly RoomOption[],
  current: string,
  placeholder: string,
): Choice[] {
  const all = new Map(rooms.map((room) => [room.id, room.name]));
  if (current !== "" && !all.has(current)) all.set(current, current);
  return [
    { value: "", label: placeholder },
    ...[...all].map(([value, label]) => ({ value, label })),
  ];
}
