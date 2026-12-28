import type { LogRecord } from '@clogd/core';
import type { Spans } from './Spans.js';

/**
 * A record that sits inside spans.
 *
 * Optional, for adapters whose records have spans: OpenTelemetry, or RecordWithSpansField.
 * Without it, span filters never match.
 */
export interface HasSpans {
  /**
   * Returns the spans around this record.
   *
   * The core calls it lazily, at most once per record.
   */
  spans(): Spans;
}

/** Tells whether a record has spans. */
export function hasSpans(record: LogRecord): record is LogRecord & HasSpans {
  return typeof (record as Partial<HasSpans>).spans === 'function';
}
