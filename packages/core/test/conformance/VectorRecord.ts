import type { LogRecord } from '../../src/LogRecord.js';

/**
 * A record from a vector case.
 *
 * It holds a channel, severity, message, template and fields. Fields named "message" or
 * "template" are ordinary fields. Dotted paths dig into nested objects and arrays; a key that holds
 * the whole path wins.
 */
export class VectorRecord implements LogRecord {
  constructor(
    private readonly channelName: string,
    private readonly severity: number,
    private readonly fields: Readonly<Record<string, unknown>> = {},
    private readonly text = '',
    private readonly format: string | undefined = undefined,
  ) {}

  channel(): string {
    return this.channelName;
  }

  level(): number {
    return this.severity;
  }

  message(): string {
    return this.text;
  }

  template(): string | undefined {
    return this.format;
  }

  field(path: string): unknown {
    if (Object.hasOwn(this.fields, path)) {
      return this.fields[path];
    }
    let value: unknown = this.fields;
    for (const key of path.split('.')) {
      if (typeof value !== 'object' || value === null || !Object.hasOwn(value, key)) {
        return undefined;
      }
      value = (value as Record<string, unknown>)[key];
    }
    return value;
  }
}
