/**
 * Values seen one after the other, as addresses are around a move: most papers
 * naming the older one come before the first paper naming the next. Most, not
 * all: a certificate copied years later still quotes the old address. A value
 * without a date proves nothing.
 */
export function successive(values: readonly (readonly string[])[]): boolean {
  if (values.some((dates) => !dates.length)) return false;
  const periods = values
    .map((dates) => [...dates].sort())
    .sort((a, b) => (a[0] ?? "").localeCompare(b[0] ?? ""));
  return periods.slice(1).every(([first = ""], index) => {
    const older = periods[index] ?? [];
    return older.filter((date) => date < first).length >= older.length * 0.75;
  });
}
