/**
 * Outside texts a run's instructions carry, such as a project's README (D-141):
 * they reach the agent without a call, so the guard learns them from here.
 * Kept in memory for the last runs only; a restarted or evicted run has an
 * unknown provenance, which the danger gate treats conservatively.
 */
const notes = new Map<string, string[]>();
const keptRuns = 200;

/** Remembers the outside texts given to this run, replacing or adding to them. */
export function noteOutside(
  runId: string,
  texts: string[],
  append = false,
): void {
  const next = append ? [...(notes.get(runId) ?? []), ...texts] : [...texts];
  notes.delete(runId);
  notes.set(runId, next);
  // A Map keeps insertion order: the oldest run is first.
  while (notes.size > keptRuns) {
    const oldest = notes.keys().next().value;
    if (oldest === undefined) break;
    notes.delete(oldest);
  }
}

/** The outside texts this run's instructions carried. */
export function outsideNotes(runId: string): string[] {
  return notes.get(runId) ?? [];
}

/** Whether this run's outside texts are still known (not evicted). */
export function outsideNotesKnown(runId: string): boolean {
  return notes.has(runId);
}
