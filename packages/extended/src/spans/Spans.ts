/**
 * The spans around one record, innermost first.
 *
 * Depth 0 is the innermost span. Fields are looked up on demand, like LogRecord.field(), so only
 * tested fields are read.
 */
export interface Spans {
  /** Returns the span names, innermost first; names may repeat. */
  names(): string[];

  /**
   * Returns a field of the span at depth; undefined or null = missing.
   *
   * Dotted paths dig into nested values.
   */
  field(depth: number, path: string): unknown;
}
