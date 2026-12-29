import type { Condition } from './Condition.js';
import type { Diagnostics } from './Diagnostics.js';

/**
 * The Patterns profile: regular expressions tested against the record's template.
 *
 * The template is read through the lookup key Condition.TEMPLATE. Core finds the pattern items,
 * directive patterns, the /regex suffix and the include and exclude variables; the profile reads
 * the patterns in them and builds the conditions. The profile does not need Fields.
 */
export interface PatternsExtension {
  /**
   * Reads one or more "~P" and "!~P" from the text, each P quoted or bare.
   *
   * Returns negate and regex per pattern, or undefined after a diagnostic (E_INVALID_ITEM).
   */
  patterns(
    text: string,
    variable: string,
    d: Diagnostics,
  ): (readonly [boolean, string])[] | undefined;

  /**
   * Matches when the template matches the regex, or, with negate, when it does not.
   *
   * Returns undefined after a diagnostic (E_INVALID_REGEX).
   */
  template(regex: string, negate: boolean, variable: string, d: Diagnostics): Condition | undefined;
}
