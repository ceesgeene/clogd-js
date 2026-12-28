import type { LogRecord } from '@clogd/core';
import { ArraySpans } from './ArraySpans.js';
import type { HasSpans } from './HasSpans.js';
import type { Spans } from './Spans.js';

/**
 * Adds spans to any LogRecord from one of its fields.
 *
 * The spans field holds a name, a list of names, or a list of {name, fields}, innermost first. For
 * adapters whose logger has no spans of its own. The field only feeds span filters, so field()
 * reports it as missing. This is an option of this implementation: the spec leaves open where an
 * adapter finds spans.
 */
export class RecordWithSpansField implements LogRecord, HasSpans {
  /** @param spansField the field that holds the spans, such as 'spans' */
  constructor(
    private readonly record: LogRecord,
    private readonly spansField: string,
  ) {}

  channel(): string {
    return this.record.channel();
  }

  level(): number {
    return this.record.level();
  }

  message(): string {
    return this.record.message();
  }

  template(): string | undefined {
    return this.record.template();
  }

  field(path: string): unknown {
    return path === this.spansField ? undefined : this.record.field(path);
  }

  spans(): Spans {
    return ArraySpans.fromValue(this.record.field(this.spansField));
  }
}
