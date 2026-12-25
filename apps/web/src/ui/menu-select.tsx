import * as Menu from "@radix-ui/react-dropdown-menu";
import type { ReactNode } from "react";
import { cn } from "../lib/cn.ts";

export type MenuOption = {
  id: string;
  label: string;
  /** Under the label, smaller. */
  hint?: string;
  icon?: ReactNode;
};

const rowClass =
  "flex min-h-9 w-full cursor-pointer items-center gap-[8px] rounded-sm px-2 py-[5px] text-sm outline-none data-[disabled]:opacity-50 data-[highlighted]:bg-hover data-[state=checked]:bg-hover";

function MaybePortal({
  inline,
  children,
}: {
  inline: boolean;
  children: ReactNode;
}) {
  return inline ? children : <Menu.Portal>{children}</Menu.Portal>;
}

/**
 * A compact choice among a few: a chip that opens a list, in the style of the
 * agents' own menu. Never a native `select` (D-222).
 */
export function MenuSelect({
  label,
  value,
  options,
  onChange,
  disabled = false,
  heading,
  side = "top",
  inline = false,
  className,
}: {
  /** What it picks, for the screen reader. */
  label: string;
  value: string;
  options: readonly MenuOption[];
  onChange: (id: string) => void;
  disabled?: boolean;
  /** A small title over the list. */
  heading?: string;
  /** Which side of the chip the list opens on, where there is room. */
  side?: "top" | "bottom";
  /** Not carried out of its parent: inside a modal dialog, which would hide it. */
  inline?: boolean;
  className?: string;
}) {
  const chosen = options.find((option) => option.id === value);
  return (
    <Menu.Root modal={false}>
      <Menu.Trigger
        disabled={disabled}
        aria-label={`${label} : ${chosen?.label ?? ""}`}
        className={cn(
          "inline-flex h-8 min-w-0 items-center gap-[5px] rounded-md px-2 text-sm text-ink-2 hover:bg-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-50",
          className,
        )}
      >
        {chosen?.icon}
        <span className="truncate">{chosen?.label}</span>
        <span aria-hidden="true" className="text-ink-3 text-xs">
          ▾
        </span>
      </Menu.Trigger>
      <MaybePortal inline={inline}>
        <Menu.Content
          align="start"
          side={side}
          sideOffset={6}
          className="pop z-50 max-h-72 min-w-52 overflow-y-auto p-[5px] text-ink"
        >
          {heading === undefined ? null : (
            <Menu.Label className="eyebrow px-2 pb-[5px] pt-[5px]">
              {heading}
            </Menu.Label>
          )}
          <Menu.RadioGroup value={value} onValueChange={onChange}>
            {options.map((option) => (
              <Menu.RadioItem
                key={option.id}
                value={option.id}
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
            ))}
          </Menu.RadioGroup>
        </Menu.Content>
      </MaybePortal>
    </Menu.Root>
  );
}
