/** Opening or writing a file for the first time can take 5 ms, mostly spent waiting, and skills can have hundreds. */
const AT_ONCE = 16;

/** Like `Promise.all(items.map(fn))`, with a limit on how many run at once. After a failure no more are started. */
export async function mapSome<T, R>(items: T[], fn: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  let failed = false;
  const work = async () => {
    while (next < items.length && !failed) {
      const i = next++;
      try {
        results[i] = await fn(items[i]);
      } catch (e) {
        failed = true;
        throw e;
      }
    }
  };
  // Waits for the ones already running, so nothing is still being written when the caller cleans up.
  const done = await Promise.allSettled(Array.from({ length: Math.min(AT_ONCE, items.length) }, work));
  for (const d of done) if (d.status === 'rejected') throw d.reason;
  return results;
}
