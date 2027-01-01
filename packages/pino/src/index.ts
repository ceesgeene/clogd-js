import type { Filter } from '@clogd/core';
import { type LogFn, type Logger, type LoggerOptions, symbols } from 'pino';
import { PinoRecord } from './PinoRecord.js';
import { fromPino, type PinoLevel, toPino } from './severity.js';

export { PinoRecord } from './PinoRecord.js';
export { fromPino, type PinoLevel, toPino } from './severity.js';

/** Options for clogd() and logMethod(). */
export interface ClogdPinoOptions {
  /** The binding that names the channel: "name" by default, as pino({ name }) and child({ name }) set it. */
  readonly channelKey?: string;
}

/** The Pino options that clogd() sets. */
export interface ClogdPinoSettings {
  level: PinoLevel;
  hooks?: { logMethod: NonNullable<NonNullable<LoggerOptions['hooks']>['logMethod']> };
}

/**
 * Returns the Pino options that filter a logger through one sink's filter: spread them into pino().
 *
 * The level is the lowest standard level the filter can pass, so Pino drops calls below it before
 * any hook runs; the logMethod hook decides the rest per channel. A sink that is not active, or
 * that passes nothing, gives level "silent".
 */
export function clogd(
  filter: Filter | undefined,
  options: ClogdPinoOptions = {},
): ClogdPinoSettings {
  if (filter === undefined || filter.isOff()) {
    return { level: 'silent' };
  }
  return { level: toPino(filter.floor()), hooks: { logMethod: logMethod(filter, options) } };
}

/**
 * Returns a Pino logMethod hook that calls the log method only for records the filter allows.
 *
 * Use it directly to combine it with a hook of your own. Child loggers inherit it.
 */
export function logMethod(
  filter: Filter,
  options: ClogdPinoOptions = {},
): (this: Logger, args: Parameters<LogFn>, method: LogFn, level: number) => void {
  const channelKey = options.channelKey ?? 'name';
  const needsRecord = filter.needsRecord();
  // Each logger keeps its channel under this key, with the bindings it came from: setBindings()
  // changes them. A property is faster than a WeakMap, and the key is private to this hook.
  const key = Symbol('clogd channel');

  return function (this: Logger, args: Parameters<LogFn>, method: LogFn, level: number): void {
    const self = this as unknown as Record<symbol, unknown>;
    const chindings = self[symbols.chindingsSym];
    let known = self[key] as readonly [unknown, string] | undefined;
    if (known === undefined || known[0] !== chindings) {
      known = [chindings, channelOf(this.bindings()[channelKey])];
      self[key] = known;
    }
    const channel = known[1];
    const severity = fromPino(level);
    if (!filter.mayAllow(severity, channel)) {
      return;
    }
    if (needsRecord && !filter.allows(new PinoRecord(this, args, severity, channel))) {
      return;
    }
    method.apply(this, args);
  };
}

/** A missing binding is the empty channel; anything else counts as its string. */
function channelOf(value: unknown): string {
  if (typeof value === 'string') {
    return value;
  }
  return value === undefined || value === null ? '' : String(value);
}
