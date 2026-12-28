import type { Condition, Diagnostics, FieldsExtension } from '@clogd/core/extension';
import { Dialect } from '../regex/Dialect.js';
import { FieldFilter } from './FieldFilter.js';

/** The Fields profile: field filters inside blocks, comparisons, "?", and through them vetoes. */
export class FieldsProfile implements FieldsExtension {
  constructor(private readonly regex: Dialect = Dialect.Portable) {}

  filter(text: string, variable: string, d: Diagnostics): Condition | undefined {
    return FieldFilter.parse(text, variable, d, this.regex);
  }
}
