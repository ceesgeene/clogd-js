/**
 * One log record, as an adapter presents it to the core.
 *
 * Named LogRecord because TypeScript already has a global Record type.
 */
export interface LogRecord {
  /** Returns the channel name as the logger gives it; "" for a record without one. */
  channel(): string;

  /**
   * Returns the severity, 1-24 on the OpenTelemetry scale.
   *
   * Level.band() gives its canonical level. Filters count a severity above 24 as 24 and one below 1
   * as 1.
   */
  level(): number;

  /** Returns the final message text, after placeholders are filled in. */
  message(): string;

  /**
   * Returns the message before placeholders are filled in, when the logging library keeps it.
   *
   * Returns undefined when it keeps none: patterns then match message().
   */
  template(): string | undefined;

  /**
   * Returns one of the record's own fields, for field filters such as {user.id=5}.
   *
   * A field is data the record carries, such as its context. Any name can be asked for, "message"
   * and "channel" included: return a value only when the record has a field of that name, never the
   * message or channel themselves. undefined or null means missing.
   */
  field(path: string): unknown;
}
