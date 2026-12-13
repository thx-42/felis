/**
 * Closes the database and leaves as soon as it is asked to: Docker gives the
 * first process of a container no default answer, and would wait, then kill it.
 */
export function stopOnSignals(close: () => void): void {
  for (const signal of ["SIGTERM", "SIGINT"] as const) {
    process.once(signal, () => {
      close();
      process.exit(0);
    });
  }
}
