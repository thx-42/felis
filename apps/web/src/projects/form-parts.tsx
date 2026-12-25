import { cn } from "../lib/cn.ts";

export function Choice<T>({
  values,
  value,
  label,
  onChange,
  disabled = false,
  groupLabel,
}: {
  values: readonly T[];
  value: T;
  label: (value: T) => string;
  onChange: (value: T) => void;
  disabled?: boolean;
  groupLabel?: string;
}) {
  return (
    <fieldset className="m-sgm" aria-label={groupLabel}>
      {values.map((entry) => (
        <button
          key={label(entry)}
          type="button"
          aria-pressed={entry === value}
          disabled={disabled}
          className={cn(entry === value && "m-on")}
          onClick={() => onChange(entry)}
        >
          {label(entry)}
        </button>
      ))}
    </fieldset>
  );
}

export function Section({
  title,
  children,
}: {
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section className="m-code-formsec">
      <h3 className="m-sub">{title}</h3>
      {children}
    </section>
  );
}
