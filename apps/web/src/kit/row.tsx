import type { ReactNode } from "react";
import { cn } from "../lib/cn.ts";
import { Icon } from "./icon.tsx";

type RowProps = {
  /** At the left: a face, an icon tile, a document. */
  lead?: ReactNode;
  title: ReactNode;
  /** One quiet line under the title. */
  text?: ReactNode;
  /** At the right: a value, a pill, a switch, a small button. */
  aside?: ReactNode;
  /** Bold title, as in a list of conversations. */
  strong?: boolean;
  className?: string | undefined;
};

function Body({ lead, title, text, aside, strong }: RowProps) {
  return (
    <>
      {lead}
      <span className="m-tx">
        {strong ? <b>{title}</b> : title}
        {text === undefined || text === null ? null : <p>{text}</p>}
      </span>
      {aside}
    </>
  );
}

/** A line of a list that says something. */
export function Row(props: RowProps) {
  return (
    <div className={cn("m-row", props.className)}>
      <Body {...props} />
    </div>
  );
}

/** A line of a list that leads somewhere; a chevron says so. */
export function RowButton({
  onClick,
  chevron = true,
  expanded,
  disabled,
  label,
  ...props
}: RowProps & {
  onClick: () => void;
  chevron?: boolean;
  /** For a line that opens on the spot. */
  expanded?: boolean;
  disabled?: boolean;
  /** Said by a screen reader instead of the whole line. */
  label?: string;
}) {
  return (
    <button
      type="button"
      className={cn("m-row", props.className)}
      aria-expanded={expanded}
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
    >
      <Body {...props} />
      {chevron ? <Icon name={expanded ? "down" : "go"} /> : null}
    </button>
  );
}

/** A line whose value is typed at its right. */
export function FieldRow({
  title,
  text,
  htmlFor,
  tall = false,
  children,
}: {
  title: ReactNode;
  text?: ReactNode;
  htmlFor: string;
  /** Several lines: the field goes under its name. */
  tall?: boolean;
  children: ReactNode;
}) {
  return (
    <label htmlFor={htmlFor} className={cn("m-row m-fdr", tall && "m-tall")}>
      <span className="m-tx">
        {title}
        {text ? <p>{text}</p> : null}
      </span>
      {children}
    </label>
  );
}
