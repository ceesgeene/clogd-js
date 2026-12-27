/** Looks up a field path, or one of the Condition keys; undefined or null when missing. */
export type Lookup = (key: string) => unknown;

/**
 * A test on a record that rules and vetoes hold.
 *
 * Core builds channel vetoes; the extensions build the rest (@clogd/extended has field, pattern
 * and span conditions).
 */
export interface Condition {
  /** Returns the weight in rule selection: more weight is more specific. */
  weight(): number;

  matches(lookup: Lookup): boolean;
}

/**
 * Lookup keys for what the core answers from the LogRecord methods.
 *
 * They start with "\0", so no field path can reach them: field filters only ever see the record's
 * own fields.
 */
export const Condition = {
  CHANNEL: '\0channel',
  TEMPLATE: '\0template',
} as const;
