const AT_ONCE = 4;

/**
 * Sends every file, a few at a time: one refused (too large, damaged link) never
 * keeps the others from going. The first refusal is thrown once all are sent.
 */
export async function addEach<F, R>(
  files: readonly F[],
  add: (file: F) => Promise<R>,
): Promise<R | undefined> {
  const added: (R | undefined)[] = [];
  let refusal: { error: unknown } | undefined;
  let next = 0;
  async function send() {
    while (next < files.length) {
      const index = next++;
      const file = files[index] as F;
      try {
        added[index] = await add(file);
      } catch (error) {
        refusal ??= { error };
      }
    }
  }
  await Promise.all(Array.from({ length: AT_ONCE }, send));
  if (refusal) throw refusal.error;
  return added.at(-1);
}
