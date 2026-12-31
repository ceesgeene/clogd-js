import { describe, expect, it } from 'vitest';
import { Config } from '../src/Config.js';
import type { ConfigOptions, Env } from '../src/ConfigOptions.js';
import { Extensions } from '../src/Extensions.js';
import { Level } from '../src/Level.js';
import { OnError } from '../src/OnError.js';
import { Profile } from '../src/Profile.js';
import { VectorRecord } from './conformance/VectorRecord.js';

/** Builds with OnError.Block: these tests check diagnostics and which sinks are built. */
function config(env: Env = {}, options: ConfigOptions = {}): Config {
  return Config.load({ ...options, env, onError: OnError.Block });
}

function allows(config: Config, channel: string, level: Level): boolean {
  const filter = config.filter('stderr');
  return filter !== undefined && !filter.isOff() && filter.allows(new VectorRecord(channel, level));
}

function codes(config: Config): string[] {
  return config.diagnostics().map((d) => d.code);
}

describe('@clogd/core alone: every profile is E_UNSUPPORTED, rules are dropped, sinks not built', () => {
  it('none() is Core only', () => {
    expect(Extensions.none().profiles()).toEqual([Profile.Core]);
  });

  it('Spans needs Fields', () => {
    expect(
      () =>
        new Extensions({
          spans: {
            span: () => {
              throw new Error();
            },
            lookup: (_, own) => own,
          },
        }),
    ).toThrow(RangeError);
  });

  it('Patterns without Fields', () => {
    expect(
      new Extensions({
        patterns: { patterns: () => undefined, template: () => undefined },
      }).profiles(),
    ).toEqual([Profile.Core, Profile.Patterns]);
  });

  it('the extensions are the profiles', () => {
    expect(new Extensions({ fields: { filter: () => undefined } }).profiles()).toEqual([
      Profile.Core,
      Profile.Fields,
    ]);
  });

  it('a rule with a field block is dropped and a veto with one stops the sink', () => {
    const c = config({
      LOG_SINKS: 'stderr,dblog',
      LOG_STDERR: 'warning, app=info, app{uid=1}=debug',
      LOG_DBLOG: 'info, !{uid=1}',
    });
    expect(c.sinks()).toEqual(['stderr']);
    expect(c.filter('dblog')).toBeUndefined();
    expect(codes(c)).toEqual(['E_UNSUPPORTED', 'E_UNSUPPORTED']);
    expect(allows(c, 'app', Level.Info)).toBe(true);
    expect(allows(c, 'app', Level.Debug)).toBe(false);
  });

  it('a directive pattern is dropped, but pattern items and the suffix stop the sink', () => {
    const rule = config({ LOG_STDERR: 'info, php~"^Deprecated"=off' });
    expect(rule.sinks()).toEqual(['stderr']);
    expect(codes(rule)).toEqual(['E_UNSUPPORTED']);
    expect(allows(rule, 'php', Level.Info)).toBe(true);

    expect(config({ LOG_STDERR: 'info, !~"^Deprecated"' }).sinks()).toEqual([]);
    expect(config({ LOG_STDERR: 'info/^GET' }).sinks()).toEqual([]);
  });

  it('include and exclude variables stop sinks', () => {
    const sink = config({ LOG_SINKS: 'stderr,dblog', LOG_DBLOG_EXCLUDE: '^Health' });
    expect(sink.sinks()).toEqual(['stderr']);
    expect(codes(sink)).toEqual(['E_UNSUPPORTED']);

    expect(config({ LOG_SINKS: 'stderr,dblog', LOG_EXCLUDE: '^Health' }).sinks()).toEqual([]);

    const disabled = config({ LOG_EXCLUDE: '' });
    expect(disabled.sinks()).toEqual(['stderr']);
    expect(codes(disabled)).toEqual([]);
  });

  it('a pattern item in a group stops every sink that uses it', () => {
    const c = config({
      LOG_SINKS: 'stderr,dblog',
      LOG_GROUP_NOISE: '!~"^Health"',
      LOG_STDERR: 'info, @noise',
      LOG_DBLOG: 'info',
    });
    expect(c.sinks()).toEqual(['dblog']);
    expect(codes(c)).toEqual(['E_UNSUPPORTED']);
  });
});
