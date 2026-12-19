/** Line icons, 24×24 with a 1.7 stroke, as in the v1.1 mockup (D-147). */
const icons = {
  tasks:
    "M9 6h11M9 12h11M9 18h11M4.5 6l.8.8L7 5M4.5 12l.8.8L7 11M4.5 18l.8.8L7 17",
  projects: "M8 7l-5 5 5 5M16 7l5 5-5 5M13.5 4.5l-3 15",
  code: "M8 7l-5 5 5 5M16 7l5 5-5 5M13.5 4.5l-3 15",
  library: "M5 4.5h4v15H5zM10.5 4.5h4v15h-4zM16 5.5l3.5-.8 2.5 14.6-3.5.8z",
  agenda:
    "M5 6h14a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1zM4 10h16M8 3.5v4M16 3.5v4",
  workflows:
    "M6 4.5a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM18 15.5a2 2 0 1 0 0 4 2 2 0 0 0 0-4zM8 6.5h5a3 3 0 0 1 3 3v6",
  agentTalks:
    "M4 5.5h11a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1H9l-3.5 3v-3H4a1 1 0 0 1-1-1v-6a1 1 0 0 1 1-1zM18.5 9.5H20a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-1v2.5L16 17.5h-4",
  safe: "M5 4.5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-13a1 1 0 0 1 1-1zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM12 9.5V8M7.5 19.5v1.5M16.5 19.5v1.5",
  artifacts: "M12 3.5l8 4.5-8 4.5L4 8zM4 12l8 4.5 8-4.5M4 16l8 4.5 8-4.5",
  org: "M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3.5 19a5.5 5.5 0 0 1 11 0M16 5.5a3 3 0 0 1 0 5.5M17.5 14.5a5.5 5.5 0 0 1 3 4.5",
} as const;

export type SpaceKey = keyof typeof icons;

export function TodayIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className="size-4 flex-none"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M4 6h16M4 12h11M4 18h14" />
    </svg>
  );
}

export function SpaceIcon({
  space,
  className = "size-4",
}: {
  space: SpaceKey;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={`${className} flex-none`}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={icons[space]} />
    </svg>
  );
}

export function MoreIcon({ className = "size-4" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={`${className} flex-none`}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.8}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="5" cy="12" r="1" />
      <circle cx="12" cy="12" r="1" />
      <circle cx="19" cy="12" r="1" />
    </svg>
  );
}
