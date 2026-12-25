import type { ReactNode } from "react";
import { GroupHead } from "./kit.tsx";

/** A titled group of a settings page, with an optional action, then the body. */
export function Section({
  title,
  action,
  children,
}: {
  title: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section>
      <GroupHead title={title} action={action} />
      {children}
    </section>
  );
}

/** Stroke icons shared by the settings rows (24x24, as in the boards). */
export function RowIcon({ children }: { children: ReactNode }) {
  return (
    <span className="m-ic">
      <svg
        viewBox="0 0 24 24"
        aria-hidden="true"
        className="m-i"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.7}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {children}
      </svg>
    </span>
  );
}
