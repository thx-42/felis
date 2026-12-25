import * as Menu from "@radix-ui/react-dropdown-menu";
import { useId } from "react";
import { cn } from "../lib/cn.ts";
import { Face } from "./face.tsx";
import type { Pickable } from "./pickable.ts";

const rowClass =
  "flex min-h-[var(--touch)] w-full cursor-pointer items-center gap-2 rounded-sm px-2 py-[5px] outline-none data-[disabled]:cursor-default data-[disabled]:opacity-50 data-[highlighted]:bg-hover data-[state=checked]:bg-hover";

type Props = {
  label: string;
  /** The chosen id; empty when nobody is. */
  value: string;
  options: readonly Pickable[];
  onChange: (id: string) => void;
  /** What to show when nobody is chosen. */
  placeholder: string;
  /** Lets the choice be taken back, by picking the placeholder. */
  clearable?: boolean;
  disabled?: boolean;
  hideLabel?: boolean;
};

function Current({ one, empty }: { one: Pickable | undefined; empty: string }) {
  if (one) return <Face one={one} />;
  return <span className="flex-1 text-left text-sm text-ink-2">{empty}</span>;
}

/**
 * Picks one member. The list is not portalled: it must stay inside the modal
 * dialogs that use it.
 */
export function AgentSelect(props: Props) {
  const { label, value, options, onChange, placeholder } = props;
  const id = useId();
  const chosen = options.find((one) => one.id === value);
  return (
    <div className="relative flex min-w-0 flex-col gap-[5px]">
      <span id={id} className={cn("label", props.hideLabel && "sr-only")}>
        {label}
      </span>
      <Menu.Root modal={false}>
        <Menu.Trigger
          disabled={props.disabled}
          aria-label={`${label} : ${chosen?.displayName ?? placeholder}`}
          className="flex min-h-[46px] w-full items-center gap-2 rounded-[11px] border border-line-2 bg-bg px-[13px] py-[5px] text-ink hover:bg-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent disabled:opacity-60"
        >
          <Current one={chosen} empty={placeholder} />
          <span aria-hidden="true" className="px-[5px] text-ink-3">
            ▾
          </span>
        </Menu.Trigger>
        <Menu.Content
          align="start"
          sideOffset={4}
          className="z-30 max-h-64 w-[var(--radix-dropdown-menu-trigger-width)] min-w-56 overflow-y-auto pop p-[5px] text-ink"
        >
          <Menu.RadioGroup value={value} onValueChange={onChange}>
            {props.clearable ? (
              <Menu.RadioItem value="" className={rowClass}>
                <span className="text-sm text-ink-2">{placeholder}</span>
              </Menu.RadioItem>
            ) : null}
            {options.map((one) => (
              <Menu.RadioItem
                key={one.id}
                value={one.id}
                disabled={one.disabled === true}
                className={rowClass}
              >
                <Face one={one} />
                <Menu.ItemIndicator className="text-accent">
                  ✓
                </Menu.ItemIndicator>
              </Menu.RadioItem>
            ))}
          </Menu.RadioGroup>
        </Menu.Content>
      </Menu.Root>
    </div>
  );
}
