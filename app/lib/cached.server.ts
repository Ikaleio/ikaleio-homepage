const TTL_MS = 60 * 60 * 1000;
const RETRY_MS = 60 * 1000;

/**
 * Runs `load` at most once an hour per server instance. When it fails, the last result stays, or
 * `fallback` if there is none yet, and the next try waits a minute.
 */
export function cached<T>(name: string, load: () => Promise<T>, fallback: T) {
  let value = fallback;
  let freshUntil = 0;

  return async () => {
    if (freshUntil > Date.now()) return value;
    try {
      value = await load();
      freshUntil = Date.now() + TTL_MS;
    } catch (error) {
      console.error(`Failed to fetch ${name}:`, error);
      freshUntil = Date.now() + RETRY_MS;
    }
    return value;
  };
}
