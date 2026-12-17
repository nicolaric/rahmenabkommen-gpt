/** Milliseconds on a clock that never jumps; `Date.now()` where none exists. */
export const monotonicNow = () =>
  typeof performance === 'undefined' ? Date.now() : performance.now();
