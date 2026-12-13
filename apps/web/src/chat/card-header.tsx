import type { ReactNode } from "react";

/** Stroke icons of the cards (24x24 paths of the maquette). */
const paths = {
  ask: "M5 5h14a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM8 10h8M8 14h5",
  server:
    "M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5",
  stats: "M5 20V11M12 20V4M19 20v-6",
  hand: "M4 5h16v11H4zM9 20h6M12 16v4",
  agent:
    "M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3.5 19a5.5 5.5 0 0 1 11 0M16 5.5a3 3 0 0 1 0 5.5M17.5 14.5a5.5 5.5 0 0 1 3 4.5",
} as const;

export type CardIconName = keyof typeof paths;

export function CardIcon({
  name,
  size = 14,
}: {
  name: CardIconName;
  size?: number;
}) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={paths[name]} />
    </svg>
  );
}

/** The head of a card: a stroke icon, then its title (14 px, 600). */
export function CardHeader({
  icon,
  children,
}: {
  icon: CardIconName;
  children: ReactNode;
}) {
  return (
    <div className="flex items-center gap-2 text-sm font-semibold">
      <span className="t3 flex">
        <CardIcon name={icon} />
      </span>
      {children}
    </div>
  );
}
