/** Pino's standard levels, lowest first, with their severity on the CLOGD scale. */
const TABLE = [
  ['trace', 10, 1],
  ['debug', 20, 5],
  ['info', 30, 9],
  ['warn', 40, 13],
  ['error', 50, 17],
  ['fatal', 60, 21], // CLOGD's emergency, alias fatal
] as const;

/** A standard Pino level name, or "silent". */
export type PinoLevel = (typeof TABLE)[number][0] | 'silent';

/**
 * Returns the severity of a Pino level value: that of the highest standard level at or below it,
 * so a custom level between two standard ones counts as the lower one; 1 below trace.
 */
export function fromPino(value: number): number {
  // A chain of comparisons: this runs on every log call that reaches the hook.
  if (value >= 40) {
    return value >= 60 ? 21 : value >= 50 ? 17 : 13;
  }
  return value >= 30 ? 9 : value >= 20 ? 5 : 1;
}

/** Returns the lowest standard Pino level whose severity is at least the given one. */
export function toPino(severity: number): PinoLevel {
  for (const [name, , s] of TABLE) {
    if (s >= severity) {
      return name;
    }
  }
  return 'silent';
}
