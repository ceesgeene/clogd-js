/** Which regular expressions field filters and patterns accept. Set in code, never by a variable. */
export const Dialect = {
  /**
   * The RE2-compatible subset: a pattern outside it is E_INVALID_REGEX. The default.
   *
   * Its syntax is translated where JavaScript writes it differently, such as (?i) and (?P<name>…).
   */
  Portable: 'portable',

  /**
   * JavaScript's RegExp as is, with the u flag and no subset check or translation.
   *
   * Only a pattern RegExp cannot compile is E_INVALID_REGEX. Config.lint() reports a pattern outside
   * the subset as W_NONPORTABLE_REGEX.
   */
  Native: 'native',
} as const;

export type Dialect = (typeof Dialect)[keyof typeof Dialect];
