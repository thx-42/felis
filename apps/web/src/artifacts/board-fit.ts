/**
 * The scale at which a board holds on the screen with a margin around it;
 * never larger than its true size (D-272).
 */
export function fit(
  w: number,
  h: number,
  screenW: number,
  screenH: number,
  margin: number,
): number {
  const room = Math.min((screenW - 2 * margin) / w, (screenH - 2 * margin) / h);
  return Math.max(0, Math.min(1, room));
}
