import type { DocumentSummary } from "@felis/shared";
import * as Popover from "@radix-ui/react-popover";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn.ts";
import {
  type DateRange,
  dateRanges,
  type FileFilters,
  type FilterOption,
  filterOptions,
  hasFilters,
  noFilters,
} from "./file-filters.ts";

type FilterKey = keyof FileFilters;
const keys: readonly FilterKey[] = ["person", "type", "date", "addedBy"];

function Chevron({ open }: { open: boolean }) {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      aria-hidden="true"
    >
      {open ? <path d="M6 6l12 12M18 6L6 18" /> : <path d="M6 9l6 6 6-6" />}
    </svg>
  );
}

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
          type="button"
          onClick={() => onPick(option.value)}
          className="flex min-h-9 items-center gap-2 rounded-sm px-2 text-left text-sm hover:bg-hover"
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
  const chip = cn(
    "btn btn-sm flex-none",
    active ? "border-transparent bg-accent-soft text-accent" : "btn-ghost",
  );
  if (active) {
    return (
      <button
        type="button"
        className={chip}
        aria-label={`${name} : ${label}`}
        onClick={() => onChange(null)}
      >
        {label}
        <Chevron open />
      </button>
    );
  }
  return (
    <Popover.Root open={open} onOpenChange={setOpen}>
      <Popover.Trigger className={chip}>
        {name}
        <Chevron open={false} />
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

/** Person, type, date, added by: each narrows the files, a tap clears it. */
export function FileFilterBar({
  documents,
  filters,
  onFilters,
}: {
  documents: readonly DocumentSummary[];
  filters: FileFilters;
  onFilters: (next: FileFilters) => void;
}) {
  const { t } = useTranslation("rooms");
  const options = filterOptions(documents);
  const dates = dateRanges.map((range: DateRange) => ({
    value: range,
    label: t(`library.files.filters.dates.${range}`),
  }));
  const choices = {
    person: asOptions(options.person),
    type: options.type.map((one) => ({
      ...one,
      label: one.value || t("library.files.uncategorized"),
    })),
    date: dates,
    addedBy: asOptions(options.addedBy),
  };
  return (
    <div
      role="toolbar"
      aria-label={t("library.files.filters.label")}
      className="flex items-center gap-1.5 overflow-x-auto pb-0.5"
    >
      {keys.map((key) => (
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
      {hasFilters(filters) ? (
        <button
          type="button"
          className="t3 flex-none px-2 text-sm hover:text-ink"
          onClick={() => onFilters(noFilters)}
        >
          {t("library.files.filters.clear")}
        </button>
      ) : null}
    </div>
  );
}
