import * as Menu from "@radix-ui/react-dropdown-menu";
import type { ReactNode } from "react";
import { cn } from "../lib/cn.ts";
import { rowClass } from "./select.tsx";

export type MultiSelectOption = {
  id: string;
  label: string;
  /** Under the label, smaller. */
  hint?: string;
  icon?: ReactNode;
  /** Always chosen, and not to be taken off. */
  fixed?: boolean;
};

/**
 * `Select`, for several values at once: the list stays open while one ticks,
 * and the field names what is chosen.
 */
export function MultiSelect({
  id,
  label,
  values,
  options,
  onChange,
  disabled = false,
  className,
}: {
  id?: string;
  /** What it picks, for the screen reader. */
  label: string;
  values: readonly string[];
  options: readonly MultiSelectOption[];
  onChange: (ids: string[]) => void;
  disabled?: boolean;
  className?: string;
}) {
  const isOn = (option: MultiSelectOption) =>
    option.fixed === true || values.includes(option.id);
  const chosen = options
    .filter(isOn)
    .map((option) => option.label)
    .join(", ");
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger
        id={id}
        disabled={disabled}
        aria-label={`${label} : ${chosen}`}
        className={cn(
          "input flex w-full min-w-0 items-center gap-2 text-left disabled:opacity-50 max-md:min-h-[var(--touch)]",
          className,
        )}
      >
        <span className="flex-1 truncate">{chosen}</span>
        <span aria-hidden="true" className="text-ink-3 text-xs">
          ▾
        </span>
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Content
          align="start"
          sideOffset={6}
          className="pop z-[70] max-h-72 min-w-[var(--radix-dropdown-menu-trigger-width)] overflow-y-auto p-[5px] text-ink"
        >
          {options.map((option) => (
            <Menu.CheckboxItem
              key={option.id}
              checked={isOn(option)}
              disabled={option.fixed === true}
              onCheckedChange={(on) =>
                onChange(
                  on
                    ? [...values, option.id]
                    : values.filter((value) => value !== option.id),
                )
              }
              // Several are ticked in a row: the list closes by a click outside.
              onSelect={(event) => event.preventDefault()}
              className={cn(rowClass, "data-[state=checked]:bg-transparent")}
            >
              {option.icon}
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate">{option.label}</span>
                {option.hint === undefined ? null : (
                  <span className="t3 truncate text-xs">{option.hint}</span>
                )}
              </span>
              <Menu.ItemIndicator className="text-accent">✓</Menu.ItemIndicator>
            </Menu.CheckboxItem>
          ))}
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
