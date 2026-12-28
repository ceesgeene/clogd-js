import { Config, type ConfigBuilder, Level, OnError, Profile } from '@clogd/core';
import { describe, expect, it } from 'vitest';
import { Profiles } from '../src/Profiles.js';
import { SpanVectorRecord } from './conformance/SpanVectorRecord.js';

/** Builds with OnError.Block: these tests check diagnostics and which sinks are built. */
function config(env: Record<string, string>, builder: ConfigBuilder = Config.builder()): Config {
  return builder.onError(OnError.Block).build(env);
}

function codes(config: Config): string[] {
  return config.diagnostics().map((d) => d.code);
}

function allows(
  config: Config,
  channel: string,
  level: Level,
  fields: Record<string, unknown> = {},
  spans: unknown[] = [],
  template?: string,
): boolean {
  const filter = config.filter('stderr');
  return (
    filter !== undefined &&
    !filter.isOff() &&
    filter.allows(new SpanVectorRecord(channel, level, fields, spans, template ?? '', template))
  );
}

describe('Profiles: some profiles but not all, what each one adds, and what stays unsupported', () => {
  it('all() is every profile', () => {
    expect(Profiles.all().profiles()).toEqual(Object.values(Profile));
  });

  it('Spans needs Fields', () => {
    expect(() => Profiles.of([Profile.Spans])).toThrow(RangeError);
  });

  it('Patterns without Fields', () => {
    const extensions = Profiles.of([Profile.Patterns]);
    expect(extensions.profiles()).toEqual([Profile.Core, Profile.Patterns]);
    const c = config(
      { LOG_STDERR: 'info, !~"^Health", app{uid=1}=debug' },
      Config.builder().extensions(extensions),
    );
    expect(codes(c)).toEqual(['E_UNSUPPORTED']);
    expect(allows(c, 'x', Level.Info, {}, [], 'Health check')).toBe(false);
    expect(allows(c, 'x', Level.Info, {}, [], 'Saved')).toBe(true);
  });

  it('Fields without Patterns', () => {
    const builder = Config.builder().extensions(Profiles.of([Profile.Fields]));
    const rule = config({ LOG_STDERR: 'info, php~"^Deprecated"=off, app{uid=1}=debug' }, builder);
    expect(codes(rule)).toEqual(['E_UNSUPPORTED']);
    expect(allows(rule, 'app', Level.Debug, { uid: 1 })).toBe(true);
    expect(allows(rule, 'php', Level.Info, {}, [], 'Deprecated: x')).toBe(true);

    const veto = config({ LOG_STDERR: 'info, !{uid=1}' }, builder);
    expect(veto.sinks()).toEqual(['stderr']);
    expect(allows(veto, 'php', Level.Error, { uid: 1 })).toBe(false);

    expect(config({ LOG_STDERR: 'info, !~"^Deprecated"' }, builder).sinks()).toEqual([]);
  });

  it('without Spans, span blocks are unsupported and span fields are not read', () => {
    const c = config(
      { LOG_STDERR: 'warning, [request]=debug, {user=5}=info' },
      Config.builder().extensions(Profiles.of([Profile.Fields, Profile.Patterns])),
    );
    expect(codes(c)).toEqual(['E_UNSUPPORTED']);
    const spans = [{ name: 'request', fields: { user: 5 } }];
    expect(allows(c, 'x', Level.Info, {}, spans)).toBe(false);
    expect(allows(c, 'x', Level.Info, { user: 5 })).toBe(true);
  });

  it('a span block in a veto stops the sink without Spans', () => {
    const c = config(
      { LOG_STDERR: 'info, ![health_check]' },
      Config.builder().extensions(Profiles.of([Profile.Fields])),
    );
    expect(c.sinks()).toEqual([]);
  });

  it('a field block tests the record and a span block the spans', () => {
    const c = config(
      { LOG_STDERR: 'warning, [{user=5}]=debug, {user=7}=info' },
      Config.builder().extensions(Profiles.all()),
    );
    const spans = [{ name: 'request', fields: { user: 5 } }];
    expect(allows(c, 'x', Level.Debug, {}, spans)).toBe(true);
    expect(allows(c, 'x', Level.Debug, { user: 5 })).toBe(false);
    expect(allows(c, 'x', Level.Info, { user: 7 })).toBe(true);
    expect(allows(c, 'x', Level.Info, {}, [{ name: 'request', fields: { user: 7 } }])).toBe(false);
  });

  it('span and field blocks are ANDed', () => {
    const c = config(
      { LOG_STDERR: 'warning, app[request{user=5}]{action=save}=debug' },
      Config.builder().extensions(Profiles.all()),
    );
    const spans = [{ name: 'request', fields: { user: 5 } }];
    expect(allows(c, 'app', Level.Debug, { action: 'save' }, spans)).toBe(true);
    expect(allows(c, 'app', Level.Debug, { action: 'save' })).toBe(false);
    expect(allows(c, 'app', Level.Debug, { action: 'load' }, spans)).toBe(false);
  });

  it.each([
    '{a=1}|{b=2}=debug',
    '[a|b]=debug',
    '[.{user=5}]=debug',
    '{a=1}app=debug',
    'app{a=1}[req]=debug',
    '[foo=bar]=debug',
  ])('misplaced or alternative blocks are rejected: %s', (item) => {
    const c = config(
      { LOG_STDERR: `warning, ${item}` },
      Config.builder().extensions(Profiles.all()),
    );
    expect(codes(c)).toEqual(['E_INVALID_FIELD_BLOCK']);
  });

  it('the export turns the suffix into a quoted pattern item', () => {
    const exported = config(
      { LOG_STDERR: 'info/^GET' },
      Config.builder().extensions(Profiles.all()),
    ).exportEnv();
    expect(exported.expanded().LOG_STDERR).toBe('info, ~"^GET"');
  });
});
