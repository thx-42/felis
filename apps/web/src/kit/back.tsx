import type { ReactNode } from "react";
import { Icon } from "./icon.tsx";

/** At the top of something opened: back to the list it came from. */
export function BackButton({
  onClick,
  children,
}: {
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button type="button" className="m-ws m-backto" onClick={onClick}>
      <Icon name="back" />
      {children}
    </button>
  );
}
