import type { ReactNode } from "react";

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
