import type { Condition, Diagnostics, PatternsExtension } from '@clogd/core/extension';
import { Dialect } from '../regex/Dialect.js';
import { TemplatePattern } from './TemplatePattern.js';

/**
 * The Patterns profile: every pattern is a TemplatePattern.
 *
 * Core reads pattern items, directive patterns, the /regex suffix and the include and exclude
 * variables. The profile does not need Fields.
 */
export class PatternsProfile implements PatternsExtension {
  constructor(private readonly regex: Dialect = Dialect.Portable) {}

  template(
    regex: string,
    negate: boolean,
    variable: string,
    d: Diagnostics,
  ): Condition | undefined {
    return TemplatePattern.compile(regex, negate, variable, d, this.regex);
  }
}
