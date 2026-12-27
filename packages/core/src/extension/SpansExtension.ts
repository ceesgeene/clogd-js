import type { LogRecord } from '../LogRecord.js';
import type { Condition, Lookup } from './Condition.js';

/** The Spans profile: span blocks, and the spans around a record in the lookup. */
export interface SpansExtension {
  /**
   * Builds the condition of a span block: [name], [name{…}] or [{…}].
   *
   * It matches inside a span named name (glob allowed, "*" = any) whose fields match all of inner.
   */
  span(name: string, inner: Condition[]): Condition;

  /**
   * Returns the record's lookup with its spans added, for span conditions.
   *
   * Other fields stay the record's own. Called once per record that a condition is tested on.
   */
  lookup(record: LogRecord, own: Lookup): Lookup;
}
