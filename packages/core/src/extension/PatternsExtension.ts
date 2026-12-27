import type { Condition } from './Condition.js';
import type { Diagnostics } from './Diagnostics.js';

/**
 * The Patterns profile: regular expressions tested against the record's template.
 *
 * The template is read through the lookup key Condition.TEMPLATE. Core reads the pattern items,
 * directive patterns, the /regex suffix and the include and exclude variables. The profile does
 * not need Fields.
 */
export interface PatternsExtension {
  /**
   * Matches when the template matches the regex, or, with negate, when it does not.
   *
   * Returns undefined after a diagnostic (E_INVALID_REGEX).
   */
  template(regex: string, negate: boolean, variable: string, d: Diagnostics): Condition | undefined;
}
