/** Stroke icons of the design editor, 24 × 24, drawn as the mockup's. */
export const iconPaths = {
  select: "M5 4l14 6.5-6 2-2 6z",
  hand: "M8 12V6a1.5 1.5 0 0 1 3 0v5M11 11V4.5a1.5 1.5 0 0 1 3 0V11M14 11V6a1.5 1.5 0 0 1 3 0v8a6 6 0 0 1-6 6h-1a5 5 0 0 1-4-2l-3-4a1.5 1.5 0 0 1 2.4-1.8L8 14",
  text: "M5 7V5h14v2M12 5v14M9 19h6",
  rectangle: "M4 6h16v12H4z",
  frame: "M9 4L7 20M17 4l-2 16M4.5 9h15M4 15h15",
  note: "M5 5h14v10l-5 5H5zM14 20v-5h5",
  pencil: "M4 20l1-4L16 5l3 3L8 19zM14 7l3 3",
  ask: "M12 4l1.8 4.7L18.5 10l-4.7 1.8L12 16.5l-1.8-4.7L5.5 10l4.7-1.3zM18 16l.7 1.8 1.8.7-1.8.7L18 21l-.7-1.8-1.8-.7 1.8-.7z",
  undo: "M9 7L4 12l5 5M4 12h10a6 6 0 0 1 0 8h-3",
  redo: "M15 7l5 5-5 5M20 12H10a6 6 0 0 0 0 8h3",
  comment:
    "M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v7a2.5 2.5 0 0 1-2.5 2.5H10l-4.5 4v-4A1.5 1.5 0 0 1 4 14.5z",
  play: "M8 5l11 7-11 7z",
  pause: "M9 5v14M15 5v14",
  restart: "M6 5v14M19 5l-9 7 9 7z",
  previous: "M15 6l-6 6 6 6",
  next: "M9 6l6 6-6 6",
  shrink: "M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5",
  expand: "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5",
  chevron: "M6 9l6 6 6-6",
  send: "M12 19V6M6 12l6-6 6 6",
  plus: "M12 5v14M5 12h14",
  minus: "M5 12h14",
  fit: "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5",
  eye: "M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12zM12 14.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
  eyeOff:
    "M3 3l18 18M10.6 6.2A9.6 9.6 0 0 1 12 6c6.4 0 10 6.5 10 6.5a17 17 0 0 1-3.2 3.8M6.6 6.9C3.7 8.7 2 12 2 12s3.6 6.5 10 6.5c1.6 0 3-.4 4.3-1M9.9 9.9a3 3 0 0 0 4.2 4.2",
  more: "M5 12h.01M12 12h.01M19 12h.01",
  sideLeft: "M4 5h16v14H4zM9.5 5v14",
  sideRight: "M4 5h16v14H4zM14.5 5v14",
} as const;

export function Icon({
  name,
  size = 18,
}: {
  name: keyof typeof iconPaths;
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
      <path d={iconPaths[name]} />
    </svg>
  );
}
