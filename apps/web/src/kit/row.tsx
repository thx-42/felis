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
  ...props
}: RowProps & {
  onClick: () => void;
  chevron?: boolean;
  /** For a line that opens on the spot. */
  expanded?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      className={cn("m-row", props.className)}
      aria-expanded={expanded}
      disabled={disabled}
      onClick={onClick}
    >
      <Body {...props} />
      {chevron ? <Icon name={expanded ? "down" : "go"} /> : null}
    </button>
  );
}
