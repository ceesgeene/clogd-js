import { Config, Extensions, Level, type LogRecord } from '@clogd/core';
import { describe, expect, it } from 'vitest';
import { PatternsProfile } from '../src/patterns/PatternsProfile.js';
import { Dialect } from '../src/regex/Dialect.js';

function record(message: string, template?: string): LogRecord {
  return {
    channel: () => 'app',
    level: () => Level.Info,
    message: () => message,
    template: () => template,
    field: () => undefined,
  };
}

function filter(env: Record<string, string>, dialect: Dialect = Dialect.Portable) {
  const config = Config.builder()
    .extensions(new Extensions({ patterns: new PatternsProfile(dialect) }))
    .build(env);
  const f = config.filter('stderr');
  if (f === undefined) throw new Error('no filter');
  return f;
}

describe('the Patterns profile in a configuration', () => {
  it('patterns match the template, or the message without one', () => {
    const f = filter({ LOG_STDERR: 'info, !~"^Order \\{id\\} paid$"' });
    expect(f.allows(record('Order 12 paid', 'Order {id} paid'))).toBe(false);
    expect(f.allows(record('Order {id} paid'))).toBe(false);
    expect(f.allows(record('Order 12 paid'))).toBe(true);
  });

  it('include and exclude variables', () => {
    const f = filter({
      LOG_STDERR: 'info',
      LOG_STDERR_INCLUDE: '(?i)^order',
      LOG_EXCLUDE: 'paid$',
    });
    expect(f.allows(record('order 12 shipped'))).toBe(true);
    expect(f.allows(record('Order 12 paid'))).toBe(false);
    expect(f.allows(record('Login'))).toBe(false);
  });

  it('a directive pattern makes a rule for matching records only', () => {
    const f = filter({ LOG_STDERR: 'warning, app~"^Deprecated"=off, app~"^Slow"=info' });
    expect(f.allows(record('Slow query'))).toBe(true);
    expect(f.allows({ ...record('Deprecated: x'), level: () => Level.Error })).toBe(false);
    expect(f.allows(record('Fast query'))).toBe(false);
  });

  it('the Native dialect lets the engine decide, and the lint reports it', () => {
    const config = Config.builder()
      .extensions(new Extensions({ patterns: new PatternsProfile(Dialect.Native) }))
      .build({ LOG_STDERR: 'info, !~"Health(?= check)"' });
    expect(config.diagnostics()).toEqual([]);
    expect(config.lint().map((d) => d.code)).toEqual(['W_NONPORTABLE_REGEX']);
    expect(config.filter('stderr')?.allows(record('Health check passed'))).toBe(false);
    expect(config.filter('stderr')?.allows(record('Health is fine'))).toBe(true);
  });
});
