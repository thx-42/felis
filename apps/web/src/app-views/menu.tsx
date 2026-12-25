import * as ContextMenu from "@radix-ui/react-context-menu";
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import {
  type ComponentType,
  type ReactElement,
  type ReactNode,
  useCallback,
  useState,
} from "react";
import type { IconName } from "../kit/icon.tsx";
import { cn } from "../lib/cn.ts";
import { LineIcon } from "../ui/line-icon.tsx";

export type MenuEntry =
  | {
      label: string;
      /** When two entries may read the same. */
      id?: string;
      onSelect: () => void;
      disabled?: boolean;
      danger?: boolean;
      /** The one at hand, ticked. */
      current?: boolean;
      /** A tooltip: why it cannot be chosen. */
      title?: string | undefined;
      hint?: string;
      /** Drawn where the list is a sheet; a menu stays words only. */
      icon?: IconName | undefined;
      /** Drawn before the words, such as a status dot. */
      mark?: ReactNode;
    }
  | { label: string; entries: MenuEntry[] }
  /** A line between two groups, under its own key. */
  | { separator: string; label?: never }
  | CheckEntry;

/** Something held or not: the menu stays open while one ticks. */
export type CheckEntry = {
  id: string;
  label: string;
  /** Under the label: why it cannot change, or what else changes. */
  hint?: string | undefined;
  dot?: ReactNode;
  checked: boolean;
  disabled?: boolean;
  onSelect: () => void;
};

type Slot = ComponentType<{ children?: ReactNode; className?: string }>;

/** The parts the dropdown and the context menu have in common. */
type Kit = {
  Item: ComponentType<{
    children?: ReactNode;
    className?: string;
    disabled?: boolean;
    onSelect?: () => void;
    title?: string | undefined;
    "aria-current"?: boolean | undefined;
  }>;
  CheckboxItem: ComponentType<{
    children?: ReactNode;
    className?: string;
    checked?: boolean;
    disabled?: boolean;
    onSelect?: (event: Event) => void;
  }>;
  Sub: ComponentType<{ children?: ReactNode }>;
  SubTrigger: Slot;
  SubContent: Slot;
  Portal: ComponentType<{
    children?: ReactNode;
    container: HTMLElement | null;
  }>;
};

const contentClass =
  "pop z-30 max-h-[min(340px,calc(100dvh-1rem))] min-w-52 max-w-72 overflow-y-auto p-[5px] text-ink";
const itemClass =
  "flex h-8 max-md:min-h-[var(--touch)] pointer-coarse:min-h-[var(--touch)] cursor-pointer select-none items-center justify-between gap-[13px] rounded-sm px-[8px] text-[13px] outline-none data-[highlighted]:bg-hover data-[disabled]:cursor-default data-[disabled]:text-ink-3";

function Check({ kit, entry }: { kit: Kit; entry: CheckEntry }) {
  const { checked, disabled = false } = entry;
  return (
    <kit.CheckboxItem
      className={cn(itemClass, "group h-auto min-h-9 justify-start py-[5px]")}
      checked={checked}
      disabled={disabled}
      onSelect={(event) => {
        event.preventDefault();
        entry.onSelect();
      }}
    >
      {entry.dot}
      <span className="flex min-w-0 flex-1 flex-col">
        <span className="truncate">{entry.label}</span>
        {entry.hint ? (
          <small className="text-xs text-ink-3">{entry.hint}</small>
        ) : null}
      </span>
      <span className="grid size-5 flex-none place-items-center rounded-[6px] border-[1.5px] border-line-2 text-transparent group-data-[state=checked]:border-accent group-data-[state=checked]:bg-accent group-data-[state=checked]:text-accent-ink group-data-[disabled]:opacity-40">
        <LineIcon
          d="M5 12.5l4.5 4.5L19 7.5"
          className="size-3 [stroke-width:2.6]"
        />
      </span>
    </kit.CheckboxItem>
  );
}

// A portal outside a native modal dialog would be inert, including submenus.
function useMenuHost() {
  const [host, setHost] = useState<HTMLDialogElement | null>(null);
  const trigger = useCallback((node: HTMLElement | null) => {
    if (node) setHost(node.closest("dialog"));
  }, []);
  return { host, trigger };
}

function Entries({
  kit,
  entries,
  host,
}: {
  kit: Kit;
  entries: MenuEntry[];
  host: HTMLElement | null;
}) {
  return entries.map((entry) =>
    "separator" in entry ? (
      <hr key={entry.separator} className="my-[5px] border-line" />
    ) : "checked" in entry ? (
      <Check key={entry.id} kit={kit} entry={entry} />
    ) : "entries" in entry ? (
      <kit.Sub key={entry.label}>
        <kit.SubTrigger className={itemClass}>
          {entry.label}
          <span aria-hidden="true">›</span>
        </kit.SubTrigger>
        <kit.Portal container={host}>
          <kit.SubContent className={contentClass}>
            <Entries host={host} kit={kit} entries={entry.entries} />
          </kit.SubContent>
        </kit.Portal>
      </kit.Sub>
    ) : (
      <kit.Item
        key={entry.id ?? entry.label}
        className={cn(
          itemClass,
          entry.hint && "h-auto py-2",
          entry.danger && "text-danger",
        )}
        disabled={entry.disabled ?? false}
        onSelect={entry.onSelect}
        title={entry.title}
        aria-current={entry.current}
      >
        <span className="flex min-w-0 items-center gap-[8px]">
          {entry.mark}
          {entry.hint ? (
            <span className="flex max-w-60 flex-col gap-[5px]">
              {entry.label}
              <small className="text-xs text-ink-3">{entry.hint}</small>
            </span>
          ) : (
            <span className="truncate">{entry.label}</span>
          )}
        </span>
        {entry.current ? (
          <LineIcon
            d="M5 12.5l4.5 4.5L19 7.5"
            className="size-3.5 flex-none text-accent [stroke-width:2.6]"
          />
        ) : null}
      </kit.Item>
    ),
  );
}

/** A button that opens a menu. */
export function ButtonMenu({
  label,
  entries,
  className,
  children,
}: {
  label: string;
  entries: MenuEntry[];
  className: string;
  children: ReactNode;
}) {
  const { host, trigger } = useMenuHost();
  return (
    <DropdownMenu.Root modal={false}>
      <DropdownMenu.Trigger
        ref={trigger}
        aria-label={label}
        title={label}
        className={className}
      >
        {children}
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal container={host}>
        <DropdownMenu.Content
          align="end"
          sideOffset={4}
          className={contentClass}
        >
          <Entries host={host} kit={DropdownMenu} entries={entries} />
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

/** The same menu on a right click (or a long press) on its child. */
export function RightClickMenu({
  entries,
  children,
}: {
  entries: MenuEntry[];
  children: ReactElement;
}) {
  const { host, trigger } = useMenuHost();
  return (
    <ContextMenu.Root modal={false}>
      <ContextMenu.Trigger ref={trigger} asChild>
        {children}
      </ContextMenu.Trigger>
      <ContextMenu.Portal container={host}>
        <ContextMenu.Content className={contentClass}>
          <Entries host={host} kit={ContextMenu} entries={entries} />
        </ContextMenu.Content>
      </ContextMenu.Portal>
    </ContextMenu.Root>
  );
}
