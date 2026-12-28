import { Condition, type Diagnostics, type Lookup } from '@clogd/core/extension';
import { Dialect } from '../regex/Dialect.js';
import { Pattern } from '../regex/Pattern.js';

/**
 * A pattern: a regular expression tested against the record's template.
 *
 * The template is LogRecord.template(), or LogRecord.message() when the logging library keeps no
 * format string. A pattern is not a field filter: no field of the record can stand in for the
 * template.
 */
export class TemplatePattern implements Condition {
  private constructor(
    private readonly regex: RegExp,
    private readonly negate: boolean,
  ) {}

  /** Returns undefined after E_INVALID_REGEX. */
  static compile(
    pattern: string,
    negate: boolean,
    variable: string,
    d: Diagnostics,
    dialect: Dialect = Dialect.Portable,
  ): TemplatePattern | undefined {
    const regex = Pattern.load(pattern, dialect, variable, d);
    return regex === undefined ? undefined : new TemplatePattern(regex, negate);
  }

  /** Returns the weight in rule selection: as much as one field filter. */
  weight(): number {
    return 1;
  }

  matches(lookup: Lookup): boolean {
    return this.regex.test(String(lookup(Condition.TEMPLATE) ?? '')) !== this.negate;
  }
}
