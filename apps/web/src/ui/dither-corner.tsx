/**
 * A circular dither fading out from the top left corner of its parent, which
 * is `relative` and clips (D-146). Content that follows sits above it.
 */
export function DitherCorner() {
  return (
    <span
      aria-hidden="true"
      className="fade fade-corner o-25 [--fade:var(--accent)]"
    />
  );
}
