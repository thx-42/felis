import type { DocumentSummary } from "@felis/shared";
import * as Popover from "@radix-ui/react-popover";
import { type ReactNode, useState } from "react";
import { useTranslation } from "react-i18next";
import { useDesktop } from "../kit/device.ts";
import { Icon } from "../kit/icon.tsx";
import {
  type FileFilters,
  type FilterOption,
  filterOptions,
  noFilters,
} from "./file-filters.ts";

type FilterKey = keyof FileFilters;
const keys: readonly FilterKey[] = ["person", "type", "date", "addedBy"];

function OptionList({
  options,
  searchable,
  onPick,
}: {
  options: readonly { value: string; label: string; count?: number }[];
  searchable: boolean;
  onPick: (value: string) => void;
}) {
  const { t } = useTranslation("rooms");
  const [needle, setNeedle] = useState("");
  const shown = options.filter((option) =>
    option.label.toLocaleLowerCase().includes(needle.trim().toLowerCase()),
  );
  return (
    <div className="flex flex-col gap-1">
      {searchable ? (
        <input
          className="input mb-1 h-9 text-sm"
          aria-label={t("library.files.filters.find")}
          placeholder={t("library.files.filters.find")}
          value={needle}
          onChange={(event) => setNeedle(event.target.value)}
        />
      ) : null}
      {shown.length === 0 ? (
        <p className="t3 px-2 py-1.5 text-sm">
          {t("library.files.filters.none")}
        </p>
      ) : null}
      {shown.map((option) => (
        <button
          key={option.value}
          disabled={option.count === 0}
          type="button"
          onClick={() => onPick(option.value)}
          className="flex min-h-9 items-center gap-2 rounded-sm px-2 text-left text-sm hover:bg-hover disabled:opacity-50"
        >
          <span className="min-w-0 flex-1 truncate">{option.label}</span>
          {option.count === undefined ? null : (
            <span className="t3 num text-xs">{option.count}</span>
          )}
        </button>
      ))}
    </div>
  );
}

function FilterButton({
  name,
  value,
  options,
  searchable,
  onChange,
}: {
  name: string;
  value: string | null;
  options: readonly { value: string; label: string; count?: number }[];
  searchable: boolean;
  onChange: (value: string | null) => void;
}) {
  const [open, setOpen] = useState(false);
  const active = value !== null;
  const label = options.find((one) => one.value === value)?.label ?? value;
  if (active) {
    return (
      <button
        type="button"
        className="m-on"
        aria-label={`${name} : ${label}`}
        onClick={() => onChange(null)}
      >
        {label}
        <Icon name="x" />
      </button>
    );
  }
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger>
        {name}
        <Icon name="down" />
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={6}
          className="pop z-50 max-h-80 w-64 overflow-y-auto p-1.5 text-ink"
        >
          <OptionList
            options={options}
            searchable={searchable}
            onPick={(picked) => {
              setOpen(false);
              onChange(picked);
            }}
          />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}

const asOptions = (list: readonly FilterOption[]) =>
  list.map((one) => ({ value: one.value, label: one.value, count: one.count }));

function useChoices(
  documents: readonly DocumentSummary[],
  filters: FileFilters,
) {
  const { t } = useTranslation("rooms");
  const options = filterOptions(documents, filters);
  const dates = options.date.map(({ value, count }) => ({
    value,
    count,
    label: t(`library.files.filters.dates.${value}`),
  }));
  return {
    person: asOptions(options.person),
    type: options.type.map((one) => ({
      ...one,
      label: one.value || t("library.files.uncategorized"),
    })),
    date: dates,
    addedBy: asOptions(options.addedBy),
  };
}

/** Person, type, date, added by: each narrows the files, a tap clears it. */
export function FileFilterBar({
  documents,
  filters,
  onFilters,
  children,
}: {
  documents: readonly DocumentSummary[];
  filters: FileFilters;
  onFilters: (next: FileFilters) => void;
  /** At the end of the line: how the files are laid out. */
  children?: ReactNode;
}) {
  const { t } = useTranslation("rooms");
  const desktop = useDesktop();
  const [expanded, setExpanded] = useState(false);
  const active = keys.filter((key) => filters[key] !== null);
  const choices = useChoices(documents, filters);
  return (
    <div
      role="toolbar"
      aria-label={t("library.files.filters.label")}
      className="m-chips"
    >
      {desktop ? null : (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          {t("library.files.filters.label")}
          {active.length ? <span>{active.length}</span> : null}
          <Icon name="down" className={expanded ? "rotate-180" : ""} />
        </button>
      )}
      {desktop ? null : children}
      {(desktop || expanded ? keys : active).map((key) => (
        <FilterButton
          key={key}
          name={t(`library.files.filters.${key}`)}
          value={filters[key]}
          options={choices[key]}
          searchable={key === "person" || key === "type"}
          onChange={(value) =>
            onFilters({ ...filters, [key]: value } as FileFilters)
          }
        />
      ))}
      {active.length > 0 ? (
        <button type="button" onClick={() => onFilters(noFilters)}>
          {t("library.files.filters.clear")}
        </button>
      ) : null}
      {desktop ? children : null}
    </div>
  );
}
