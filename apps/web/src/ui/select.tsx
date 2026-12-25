import * as Menu from "@radix-ui/react-dropdown-menu";
import { type ReactNode, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";

export type SelectOption = {
  id: string;
  label: string;
  /** Under the label, smaller. */
  hint?: string;
  icon?: ReactNode;
  disabled?: boolean;
  /** A heading shown over the first option that carries it. */
  group?: string;
};

export const rowClass =
  "flex min-h-9 w-full cursor-pointer items-center gap-[8px] rounded-sm px-2 py-[5px] text-sm outline-none data-[disabled]:opacity-50 data-[highlighted]:bg-hover data-[state=checked]:bg-hover";

/**
 * A field that picks one value among several, drawn like the other inputs:
 * the label stays out of sight, the placeholder says what to pick. Never a
 * native `select` (D-222).
 */
export function Select({
  label,
  placeholder: hint,
  value,
  options,
  onChange,
  disabled = false,
  className,
}: {
  /** What it picks, for the screen reader. */
  label: string;
  /** Shown while nothing is chosen. */
  placeholder?: string;
  value: string;
  options: readonly SelectOption[];
  onChange: (id: string) => void;
  disabled?: boolean;
  className?: string;
}) {
  const { t } = useTranslation("common");
  const placeholder = hint ?? t("choose");
  const chosen = options.find((option) => option.id === value);
  const trigger = useRef<HTMLButtonElement>(null);
  // A modal dialog covers the rest of the page: its lists open inside it.
  const [dialog, setDialog] = useState<HTMLElement | null>(null);
  return (
    <Menu.Root
      modal={false}
      onOpenChange={() => setDialog(trigger.current?.closest("dialog") ?? null)}
    >
      <Menu.Trigger
        ref={trigger}
        disabled={disabled}
        aria-label={`${label} : ${chosen?.label ?? placeholder}`}
        className={cn(
          "input flex w-full min-w-0 items-center gap-2 text-left max-md:min-h-[var(--touch)] disabled:opacity-50",
          className,
        )}
      >
        {chosen?.icon}
        <span className={cn("flex-1 truncate", chosen ? "" : "t3")}>
          {chosen?.label ?? placeholder}
        </span>
        <span aria-hidden="true" className="text-ink-3 text-xs">
          ▾
        </span>
      </Menu.Trigger>
      <Menu.Portal container={dialog}>
        <Menu.Content
          align="start"
          sideOffset={6}
          className="pop z-[70] max-h-72 min-w-[var(--radix-dropdown-menu-trigger-width)] overflow-y-auto p-[5px] text-ink"
        >
          <Menu.RadioGroup value={value} onValueChange={onChange}>
            {options.map((option, index) => (
              <div key={option.id}>
                {option.group !== undefined &&
                option.group !== options[index - 1]?.group ? (
                  <Menu.Label className="eyebrow px-2 pb-[5px] pt-[5px]">
                    {option.group}
                  </Menu.Label>
                ) : null}
                <Menu.RadioItem
                  value={option.id}
                  disabled={option.disabled ?? false}
                  className={rowClass}
                >
                  {option.icon}
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate">{option.label}</span>
                    {option.hint === undefined ? null : (
                      <span className="t3 truncate text-xs">{option.hint}</span>
                    )}
                  </span>
                  <Menu.ItemIndicator className="text-accent">
                    ✓
                  </Menu.ItemIndicator>
                </Menu.RadioItem>
              </div>
            ))}
          </Menu.RadioGroup>
        </Menu.Content>
      </Menu.Portal>
    </Menu.Root>
  );
}
