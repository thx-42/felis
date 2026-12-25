import { type ReactNode, useEffect, useId, useRef } from "react";
import { cn } from "../lib/cn.ts";
import { Icon } from "./icon.tsx";

export type Option<T extends string> = { id: T; label: ReactNode };

type ChoiceProps<T extends string> = {
  label: string;
  value: T;
  options: readonly Option<T>[];
  onChange: (id: T) => void;
  className?: string;
};

/** The parts of one page, side by side. */
export function Tabs<T extends string>(props: ChoiceProps<T>) {
  const list = useRef<HTMLDivElement>(null);
  // Many tabs scroll sideways: the open one stays in sight.
  // biome-ignore lint/correctness/useExhaustiveDependencies: when it changes.
  useEffect(() => {
    list.current
      ?.querySelector('[aria-selected="true"]')
      ?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [props.value]);
  return (
    <div
      ref={list}
      className={cn("m-tabs", props.className)}
      role="tablist"
      aria-label={props.label}
    >
      {props.options.map((option) => (
        <button
          key={option.id}
          type="button"
          role="tab"
          aria-selected={option.id === props.value}
          className={option.id === props.value ? "m-on" : undefined}
          onClick={() => props.onChange(option.id)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

function Choices<T extends string>({
  look,
  ...props
}: ChoiceProps<T> & { look: string }) {
  return (
    <fieldset
      className={cn(look, "m-0 min-w-0 border-0", props.className)}
      aria-label={props.label}
    >
      {props.options.map((option) => (
        <button
          key={option.id}
          type="button"
          aria-pressed={option.id === props.value}
          className={option.id === props.value ? "m-on" : undefined}
          onClick={() => props.onChange(option.id)}
        >
          {option.label}
        </button>
      ))}
    </fieldset>
  );
}

/** Filters above a list: they scroll sideways when they are many. */
export function Chips<T extends string>(props: ChoiceProps<T>) {
  return <Choices look="m-chips" {...props} />;
}

/** One value among two to four, all in sight. */
export function Segmented<T extends string>(props: ChoiceProps<T>) {
  return <Choices look="m-sgm" {...props} />;
}

export function Switch({
  label,
  checked,
  disabled = false,
  onChange,
}: {
  label: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      className="m-sw"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
    />
  );
}

/** The search field at the top of a list or a page. */
export function SearchField({
  placeholder,
  value,
  autoFocus = false,
  onChange,
}: {
  placeholder: string;
  value: string;
  autoFocus?: boolean;
  onChange: (value: string) => void;
}) {
  const id = useId();
  return (
    <label className="m-search" htmlFor={id}>
      <Icon name="search" />
      <input
        id={id}
        type="search"
        // biome-ignore lint/a11y/noAutofocus: only in a sheet opened to search.
        autoFocus={autoFocus}
        placeholder={placeholder}
        aria-label={placeholder}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}
