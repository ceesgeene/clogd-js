import type { LogRecord } from '@clogd/core';
import type { Condition, Lookup, SpansExtension } from '@clogd/core/extension';
import { FieldFilter } from '../fields/FieldFilter.js';
import { ArraySpans } from './ArraySpans.js';
import { hasSpans } from './HasSpans.js';
import type { Spans } from './Spans.js';

/**
 * The Spans profile: span blocks, and the spans around a record in the lookup.
 *
 * Spans come from records that implement HasSpans; RecordWithSpansField adds them from one record
 * field.
 */
export class SpansProfile implements SpansExtension {
  span(name: string, inner: Condition[]): Condition {
    return FieldFilter.span(name, inner);
  }

  /**
   * Adds the record's spans to its lookup.
   *
   * FieldFilter.SPANS gives the record's spans, read once; every other field is the record's own.
   */
  lookup(record: LogRecord, own: Lookup): Lookup {
    let spans: Spans | undefined;
    return (field) => {
      if (field !== FieldFilter.SPANS) {
        return own(field);
      }
      spans ??= hasSpans(record) ? record.spans() : ArraySpans.none();
      return spans;
    };
  }
}
