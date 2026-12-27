import { describe, expect, it } from 'vitest';
import { Config } from '../src/Config.js';
import { Extensions } from '../src/Extensions.js';
import type { Condition, Lookup } from '../src/extension/Condition.js';
import type { Filter } from '../src/Filter.js';
import { Level } from '../src/Level.js';
import type { LogRecord } from '../src/LogRecord.js';
import { VectorRecord } from './conformance/VectorRecord.js';

/** A stand-in Fields extension: "f=v" tests one field for one value. */
function fields(): Extensions {
  return new Extensions({
    fields: {
      filter(text: string): Condition {
        const [field = '', value = ''] = text.split(/=(.*)/s);
        return {
          weight: () => 1,
          matches: (lookup: Lookup) => String(lookup(field)) === value,
        };
      },
    },
  });
}

function filter(directives: string, extensions = Extensions.none(), separator?: string): Filter {
  const f = Config.builder()
    .extensions(extensions)
    .separator(separator)
    .build({ LOG_STDERR: directives })
    .filter('stderr');
  if (f === undefined) throw new Error('no filter');
  return f;
}

function record(
  fields: Record<string, unknown> = {},
  channel = 'app',
  level: number = Level.Info,
): LogRecord {
  return {
    channel: () => channel,
    level: () => level,
    message: () => 'GET /health',
    template: () => '{method} {path}',
    field: (path) => fields[path],
  };
}

describe('Filter: the fast path, needsRecord(), channel vetoes and what field filters read', () => {
  it('a level-only filter needs no record', () => {
    const f = filter('warning, php=error, cron=off');
    expect(f.needsRecord()).toBe(false);
    expect(f.allows(new VectorRecord('app', Level.Warning))).toBe(true);
    expect(f.allows(new VectorRecord('php', Level.Warning))).toBe(false);
    expect(f.allows(new VectorRecord('cron', Level.Emergency))).toBe(false);
  });

  it('the fast path reads no field', () => {
    const r: LogRecord = {
      channel: () => 'app',
      level: () => Level.Error,
      message: () => '',
      template: () => undefined,
      field: (path) => {
        throw new Error(`field(${path}) read on the fast path`);
      },
    };
    expect(filter('warning').allows(r)).toBe(true);
  });

  it('a rule or veto with conditions needs the record', () => {
    expect(filter('warning, app{uid=1}=debug', fields()).needsRecord()).toBe(true);
    expect(filter('warning, !{uid=1}', fields()).needsRecord()).toBe(true);
  });

  it('a veto still applies when the channel has no rules with conditions', () => {
    const f = filter('info, !{uid=1}', fields());
    expect(f.allows(new VectorRecord('app', Level.Info, { uid: 1 }))).toBe(false);
    expect(f.allows(new VectorRecord('app', Level.Info, { uid: 2 }))).toBe(true);
    expect(f.allows(new VectorRecord('app', Level.Debug, { uid: 2 }))).toBe(false);
  });

  it("a range's ceiling is the end of max's band", () => {
    const f = filter('info..warning');
    expect(f.needsRecord()).toBe(false);
    expect(f.allows(new VectorRecord('app', 16))).toBe(true);
    expect(f.allows(new VectorRecord('app', Level.Error))).toBe(false);
    expect(f.allows(new VectorRecord('app', Level.Debug))).toBe(false);
    expect(f.mayAllow(Level.Warning, 'app')).toBe(true);
    expect(f.mayAllow(Level.Error, 'app')).toBe(false);
    expect(f.floor()).toBe(Level.Info);
  });

  it('mayAllow() joins the ranges of rules with conditions', () => {
    const f = filter('error, app{uid=1}=debug..info', fields());
    expect(f.mayAllow(Level.Debug, 'app')).toBe(true);
    expect(f.mayAllow(Level.Warning, 'app')).toBe(false);
    expect(f.mayAllow(Level.Error, 'app')).toBe(true);
    expect(f.allows(new VectorRecord('app', Level.Error, { uid: 1 }))).toBe(false);
    expect(f.allows(new VectorRecord('app', Level.Error, { uid: 2 }))).toBe(true);
  });

  it("field filters read only the record's own fields", () => {
    const f = filter('info, !{message=GET /health}, !{channel=http}', fields());
    expect(f.allows(record({}, 'http'))).toBe(true); // neither the message nor the channel is a field
    expect(f.allows(record({ message: 'GET /health' }, 'http'))).toBe(false);
  });

  it('channel vetoes need no record', () => {
    const f = filter('debug, app=error, !php|"legacy/import", !cron*');
    expect(f.needsRecord()).toBe(false);
    expect(f.mayAllow(Level.Emergency, 'php')).toBe(false);
    expect(f.mayAllow(Level.Emergency, 'legacy/import')).toBe(false);
    expect(f.mayAllow(Level.Emergency, 'cron.daily')).toBe(false);
    expect(f.mayAllow(Level.Error, 'app')).toBe(true);
    expect(f.allows(new VectorRecord('php', Level.Emergency))).toBe(false);
    expect(f.allows(new VectorRecord('mail', Level.Debug))).toBe(true);
  });

  it('a channel veto with a field block needs the record', () => {
    const f = filter('info, !app{uid=1}', fields());
    expect(f.needsRecord()).toBe(true);
    expect(f.mayAllow(Level.Info, 'app')).toBe(true);
    expect(f.allows(new VectorRecord('app', Level.Info, { uid: 1 }))).toBe(false);
    expect(f.allows(new VectorRecord('app', Level.Info, { uid: 2 }))).toBe(true);
    expect(f.allows(new VectorRecord('php', Level.Info, { uid: 1 }))).toBe(true);
  });

  it('a separator makes rules cover descendants', () => {
    const directives = 'warning, orders=debug, orders::legacy=error, order*=info';
    const f = filter(directives, Extensions.none(), '::');
    expect(f.mayAllow(Level.Debug, 'orders::payment')).toBe(true); // longer prefix than order*
    expect(f.mayAllow(Level.Warning, 'orders::legacy::import')).toBe(false); // the deeper ancestor
    expect(f.mayAllow(Level.Info, 'orderservice')).toBe(true); // not a descendant: the glob
    expect(f.mayAllow(Level.Debug, 'orders::')).toBe(false); // no character after the separator

    expect(filter(directives).mayAllow(Level.Debug, 'orders::payment')).toBe(false); // flat: the glob
  });

  it('a veto with a field block follows the hierarchy', () => {
    const f = filter('info, !app{uid=1}', fields(), '.');
    expect(f.allows(new VectorRecord('app.db', Level.Info, { uid: 1 }))).toBe(false);
    expect(f.allows(new VectorRecord('app.db', Level.Info, { uid: 2 }))).toBe(true);
  });

  it('a longer prefix beats more literal characters', () => {
    const f = filter('warning, orders*=debug, *.payment=error, a*b*=error, abc*=debug');
    expect(f.mayAllow(Level.Debug, 'orders.payment')).toBe(true);
    expect(f.mayAllow(Level.Debug, 'abcb')).toBe(true); // abc* has the longer prefix
  });

  it('severities outside the scale count as its nearest end', () => {
    const f = filter('warning, cron=off, app=error..emergency, debug=trace..trace');
    for (const severity of [25, 99, Number.MAX_SAFE_INTEGER, Number.POSITIVE_INFINITY]) {
      expect(f.allows(new VectorRecord('cron', severity)), `off, ${severity}`).toBe(false);
      expect(f.mayAllow(severity, 'cron'), `off, ${severity}`).toBe(false);
      expect(f.allows(new VectorRecord('app', severity)), `error..emergency, ${severity}`).toBe(
        true,
      );
      expect(f.mayAllow(severity, 'app'), `error..emergency, ${severity}`).toBe(true);
    }
    for (const severity of [0, -5, Number.MIN_SAFE_INTEGER, Number.NEGATIVE_INFINITY]) {
      expect(f.allows(new VectorRecord('debug', severity)), `trace, ${severity}`).toBe(true);
      expect(f.allows(new VectorRecord('php', severity)), `warning, ${severity}`).toBe(false);
    }
  });

  it.each([
    ['glob', '*'],
    ['question mark', '?'],
    ['quote', '"'],
    ['whitespace', ' / '],
  ])('an invalid separator is refused: %s', (_, separator) => {
    expect(() => Config.builder().separator(separator).build({})).toThrow(RangeError);
  });
});
