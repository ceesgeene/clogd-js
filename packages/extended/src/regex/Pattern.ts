import { DiagnosticCode } from '@clogd/core';
import type { Diagnostics } from '@clogd/core/extension';
import { Dialect } from './Dialect.js';
import { Portable } from './Portable.js';
import { translate } from './translate.js';

/**
 * Bare patterns, as field filters and patterns write them, compiled to a RegExp.
 *
 * Unanchored, tested with test(); flags only inline, such as (?i). The u flag is always on.
 */
export const Pattern = {
  /**
   * Compiles a bare pattern to a RegExp.
   *
   * Returns the reason instead when the pattern is outside the subset (Portable only), has no
   * JavaScript equivalent, or does not compile.
   */
  compile(pattern: string, dialect: Dialect = Dialect.Portable): RegExp | string {
    let source = pattern;
    let flags = 'u';
    if (dialect === Dialect.Portable) {
      const violation = Portable.violation(pattern);
      if (violation !== undefined) {
        return violation;
      }
      const translated = translate(pattern);
      if ('error' in translated) {
        return translated.error;
      }
      source = translated.source;
      flags += translated.flags;
    }
    try {
      return new RegExp(source, flags);
    } catch {
      return 'does not compile';
    }
  },

  /**
   * Compiles a pattern of a configuration, and reports what goes wrong.
   *
   * Adds E_INVALID_REGEX when it fails; in the Native dialect, a lint-only W_NONPORTABLE_REGEX when
   * the pattern is outside the portable subset.
   */
  load(pattern: string, dialect: Dialect, variable: string, d: Diagnostics): RegExp | undefined {
    const regex = Pattern.compile(pattern, dialect);
    if (typeof regex === 'string') {
      d.add(DiagnosticCode.InvalidRegex, variable, pattern, `The pattern ${regex}.`);
      return undefined;
    }
    const why = dialect === Dialect.Native ? Portable.violation(pattern) : undefined;
    if (why !== undefined) {
      d.lint(
        DiagnosticCode.NonportableRegex,
        variable,
        pattern,
        `The pattern ${why}; other implementations may refuse it or read it differently.`,
      );
    }
    return regex;
  },
} as const;
