declare global {
  interface Window {
    /** The analytics script, which only loads on ikale.io. */
    rybbit?: { event: (name: string) => void };
  }
}

const reported = new Set<string>();

/** Reports something the visitor did, at most once per page load, so that counts mean visits. */
export function trackOnce(event: string) {
  if (reported.has(event) || !window.rybbit) return;
  reported.add(event);
  window.rybbit.event(event);
}
