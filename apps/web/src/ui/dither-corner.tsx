/**
 * A circular dither fading out from the top left corner of its parent, which
 * is `relative` (D-146). Clipped in a layer of its own, so that the 480 px of
 * the effect never make the parent scroll.
 */
export function DitherCorner() {
  return (
    <span
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 overflow-hidden"
    >
      <span className="fade fade-corner size-80 opacity-[0.08] [--fade:var(--accent)] [-webkit-mask-size:100%_100%] [mask-size:100%_100%]" />
    </span>
  );
}
