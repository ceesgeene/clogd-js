import { format } from 'node:util';
import type { LogRecord } from '@clogd/core';
import { type Logger, symbols } from 'pino';

/**
 * One call to a Pino log method, seen as a LogRecord.
 *
 * The fields are those of the merging object (an Error as its errorKey, "err" by default), then the
 * logger's bindings. The template, which patterns match, is the message string before %s-style
 * interpolation; message() is only used when there is none. Fields that Pino adds later, through
 * mixin() or formatters, are not visible.
 */
export class PinoRecord implements LogRecord {
  readonly #logger: Logger;
  readonly #args: readonly unknown[];
  readonly #severity: number;
  readonly #channel: string;
  #parsed: Parsed | undefined;
  #bindings: Record<string, unknown> | undefined;

  constructor(logger: Logger, args: readonly unknown[], severity: number, channel: string) {
    this.#logger = logger;
    this.#args = args;
    this.#severity = severity;
    this.#channel = channel;
  }

  channel(): string {
    return this.#channel;
  }

  level(): number {
    return this.#severity;
  }

  message(): string {
    const { template, rest } = this.#parse();
    if (template === undefined) {
      return '';
    }
    return rest.length === 0 ? template : format(template, ...rest);
  }

  template(): string | undefined {
    return this.#parse().template;
  }

  field(path: string): unknown {
    const fields = this.#parse().fields;
    if (fields !== undefined) {
      const found = dig(fields, path);
      if (found !== undefined && found !== null) {
        return found;
      }
    }
    this.#bindings ??= this.#logger.bindings();
    return dig(this.#bindings, path);
  }

  #parse(): Parsed {
    this.#parsed ??= parse(this.#logger, this.#args);
    return this.#parsed;
  }
}

interface Parsed {
  fields: Record<string, unknown> | undefined;
  template: string | undefined;
  rest: unknown[];
}

/** Splits a log call's arguments as Pino does: an optional merging object, a message, its arguments. */
function parse(logger: Logger, args: readonly unknown[]): Parsed {
  const [first, ...others] = args;
  if (typeof first !== 'object' || first === null) {
    return {
      fields: undefined,
      template: first === undefined ? undefined : String(first),
      rest: others,
    };
  }

  const keys = logger as unknown as Record<symbol, string | undefined>;
  const [msg, ...rest] = others;
  let fields: Record<string, unknown>;
  let template = typeof msg === 'string' ? msg : undefined;
  if (first instanceof Error) {
    fields = { [keys[symbols.errorKeySym] ?? 'err']: first };
    template ??= first.message;
  } else {
    const object = first as Record<string, unknown>;
    const messageKey = keys[symbols.messageKeySym] ?? 'msg';
    const fromObject = object[messageKey];
    template ??= typeof fromObject === 'string' ? fromObject : undefined;
    const nestedKey = keys[symbols.nestedKeySym];
    fields = nestedKey ? { [nestedKey]: object } : object;
  }
  return { fields, template, rest: typeof msg === 'string' ? rest : [] };
}

/** The whole key first, then a dotted path through objects. */
function dig(value: unknown, path: string): unknown {
  if (typeof value !== 'object' || value === null) {
    return undefined;
  }
  const object = value as Record<string, unknown>;
  if (path in object) {
    return object[path];
  }
  const dot = path.indexOf('.');
  if (dot < 0) {
    return undefined;
  }
  const child = object[path.slice(0, dot)];
  return child === undefined || child === null ? undefined : dig(child, path.slice(dot + 1));
}
