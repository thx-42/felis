import { cn } from "../lib/cn.ts";

/** Line icons for tabs and search results, 24×24 at 1.7 (D-147). */
const shapes = {
  history: "M3 11a9 9 0 1 1 2 7M3 5v6h6M12 7v5l4 2",
  summary: "M5 3h10l4 4v14H5zM14 3v5h5M8 12h8M8 16h5",
  profile:
    "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 6.5a3 3 0 1 0 0 6 3 3 0 0 0 0-6M5.5 18.2a7.5 7.5 0 0 1 13 0",
  people:
    "M10 4a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7M3 20v-2a7 5 0 0 1 14 0v2M16 4.5a3.5 3.5 0 0 1 0 6.5M18 14q3 1 3 5",
  room: "M9.5 4l-2 16M16.5 4l-2 16M4.5 9h16M3.5 15h16",
  messages:
    "M5 5.5h14a1.5 1.5 0 0 1 1.5 1.5v8.5a1.5 1.5 0 0 1-1.5 1.5H10l-4.5 3.5V17H5a1.5 1.5 0 0 1-1.5-1.5V7A1.5 1.5 0 0 1 5 5.5z",
  agents:
    "M5 10V4.5l3.5 3h7L19 4.5V10M5 10a7 7 0 0 0 14 0M9.5 12.5h.01M14.5 12.5h.01",
  settings:
    "M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6zM12 3v2.5M12 18.5V21M3 12h2.5M18.5 12H21M5.6 5.6l1.8 1.8M16.6 16.6l1.8 1.8M5.6 18.4l1.8-1.8M16.6 7.4l1.8-1.8",
  search: "M11 4.5a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM16 16l4.5 4.5",
  workspace: "M4 10.5 12 4l8 6.5V20h-5.5v-5.5h-5V20H4z",
  projects: "M9 7l-5 5 5 5M15 7l5 5-5 5",
  tasks: "M9 6h11M9 12h11M9 18h11M4 6l1 1 2-2M4 12l1 1 2-2M4 18l1 1 2-2",
  agenda: "M5 5.5h14v14H5zM5 9.5h14M9 3.5v4M15 3.5v4",
  artifacts:
    "M12 3l8.5 4.5L12 12 3.5 7.5zM3.5 12L12 16.5 20.5 12M3.5 16.5L12 21l8.5-4.5",
  library: "M5 4.5h4v15H5zM10.5 4.5h4v15h-4zM16 5.5l3.5-.8 2.5 14.6-3.5.8z",
} as const;

export type GlyphName = keyof typeof shapes;

export function Glyph({
  name,
  className,
}: {
  name: GlyphName;
  className?: string;
}) {
  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={cn("size-4 flex-none", className)}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={shapes[name]} />
    </svg>
  );
}
