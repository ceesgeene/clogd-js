import { afterEach, describe, expect, it } from 'vitest';
import { Config } from '../src/Config.js';
import type { ConfigBuilder, Env } from '../src/ConfigBuilder.js';
import { ConfigError } from '../src/ConfigError.js';
import { Level } from '../src/Level.js';
import { OnError } from '../src/OnError.js';
import { VectorRecord } from './conformance/VectorRecord.js';

/** Builds with OnError.Block: these tests check diagnostics and which sinks are built. */
function config(env: Env = {}, builder: ConfigBuilder = Config.builder()): Config {
  return builder.onError(OnError.Block).build(env);
}

function allows(config: Config, sink: string, channel: string, level: Level): boolean {
  const filter = config.filter(sink);
  return filter !== undefined && !filter.isOff() && filter.allows(new VectorRecord(channel, level));
}

function codes(config: Config): string[] {
  return config.diagnostics().map((d) => d.code);
}

describe('Config: what the shared vectors do not cover', () => {
  it('errors refuse the configuration by default', () => {
    expect.assertions(3);
    try {
      Config.builder().build({ LOG_STDERR: 'warnig, !app=debug' });
    } catch (e) {
      expect(e).toBeInstanceOf(ConfigError);
      expect((e as ConfigError).diagnostics.map((d) => d.code)).toEqual([
        'E_UNKNOWN_LEVEL',
        'E_INVALID_ITEM',
      ]);
      expect((e as ConfigError).message).toMatch(
        /^The logging configuration has 2 errors:\n- E_UNKNOWN_LEVEL in LOG_STDERR/,
      );
    }
  });

  it('a valid configuration is not refused', () => {
    expect(Config.builder().build({ LOG_STDERR: 'info, app=debug' }).sinks()).toEqual(['stderr']);
  });

  it('sink names are looked up by key', () => {
    const c = config(
      { LOG_SINKS: 'My-Sink', LOG_MY_SINK: 'error', LOG_MY_SINK_PATH: '/tmp/x' },
      Config.builder().available({ 'my-sink': ['path'] }),
    );
    expect(c.sinks()).toEqual(['my_sink']);
    expect(c.filter('my-sink')).toBeDefined();
    expect(c.options('MY-SINK')).toEqual({ path: '/tmp/x' });
  });

  it('only declared options are read', () => {
    const c = config(
      { LOG_STDERR_FORMAT: 'line', LOG_STDERR_SECRET: 'x' },
      Config.builder().available({ stderr: ['format'] }),
    );
    expect(c.options('stderr')).toEqual({ format: 'line' });
  });

  it('the environment beats defaults, and merged values beat the environment', () => {
    const env = { LOG_SINKS: 'stderr,dblog', LOG_STDERR: 'error' };
    // a value merged in, such as from a flag
    const c = config(
      { ...env, LOG_SINKS: 'stderr' },
      Config.builder().defaults({ STDERR: 'debug' }),
    );
    expect(c.sinks()).toEqual(['stderr']);
    expect(allows(c, 'stderr', 'x', Level.Warning)).toBe(false);
    expect(allows(c, 'stderr', 'x', Level.Error)).toBe(true);
  });

  it('LOG_LEVEL is the base of every sink', () => {
    const c = config({ LOG_LEVEL: 'notice' });
    expect(allows(c, 'stderr', 'x', Level.Notice)).toBe(true);
    expect(allows(c, 'stderr', 'x', Level.Info)).toBe(false);
  });

  it('LOG_LEVEL takes one level name', () => {
    expect(codes(config({ LOG_LEVEL: 'info, php=debug' }))).toEqual(['E_UNKNOWN_LEVEL']);
    expect(codes(config({ LOG_LEVEL: 'info..warning' }))).toEqual(['E_UNKNOWN_LEVEL']);
  });

  it('reserved sink names are skipped', () => {
    const c = config({ LOG_SINKS: 'stderr,level,include_x' });
    expect(c.sinks()).toEqual(['stderr']);
    expect(codes(c)).toEqual(['E_RESERVED_SINK', 'E_RESERVED_SINK']);
  });

  it('an unknown sink is a warning', () => {
    const c = config({ LOG_SINKS: 'stderr,loki' }, Config.builder().available({ stderr: [] }));
    expect(c.sinks()).toEqual(['stderr']);
    expect(codes(c)).toEqual(['W_UNKNOWN_SINK']);
    expect(c.diagnostics()[0]?.isError()).toBe(false);
  });

  it('the context selects its sink list', () => {
    const env = { LOG_SINKS: 'stderr', LOG_SINKS_CLI: 'stderr,dblog' };
    expect(config(env, Config.builder().context('cli')).sinks()).toEqual(['stderr', 'dblog']);
    expect(config({ ...env, LOG_CONTEXT: 'cli' }).sinks()).toEqual(['stderr', 'dblog']);
    expect(config(env, Config.builder().context('web')).sinks()).toEqual(['stderr']);
  });

  it('the compact form, with comments and sections', () => {
    const c = config({
      LOG_SINKS: 'stderr,dblog',
      LOG: '# shared\n@noise: off, cron;\n*: @noise;\nstderr: info;\ndblog: error;',
    });
    expect(codes(c)).toEqual([]);
    expect(allows(c, 'stderr', 'php', Level.Info)).toBe(true);
    expect(allows(c, 'stderr', 'cron', Level.Emergency)).toBe(false);
    expect(allows(c, 'dblog', 'php', Level.Warning)).toBe(false);
    expect(c.groups()).toEqual(['noise']);
  });

  it('a section needs a key', () => {
    expect(codes(config({ LOG: 'stderr info' }))).toEqual(['E_SECTION_NO_KEY']);
  });

  it('a missing semicolon is reported', () => {
    expect(codes(config({ LOG: 'stderr: info\ndblog: error' }))).toContain('E_MISSING_SEPARATOR');
  });

  it('a sink that passes nothing is off', () => {
    const c = config({ LOG_SINKS: 'stderr,dblog', LOG_DBLOG: 'off' });
    expect(c.filter('dblog')?.isOff()).toBe(true);
    expect(c.filter('stderr')?.isOff()).toBe(false);
  });

  it('the lint lists unread variables, on request only', () => {
    const c = config({ LOG_STDER: 'debug', LOG_CHANNEL: 'stack', LOG_SINKS: 'stderr' });
    expect(codes(c)).toEqual([]);
    const lint = c.lint(['LOG_CHANNEL']);
    expect(lint.map((d) => d.variable)).toEqual(['LOG_STDER']);
    expect(lint[0]?.code).toBe('W_UNKNOWN_VARIABLE');
  });

  it('a name that starts with a digit is only linted', () => {
    const c = Config.builder().build({ LOG_STDERR: 'info', LOG_1: 'debug' });
    expect(c.diagnostics()).toEqual([]); // loads without errors
    expect(c.sinks()).toEqual(['stderr']);
    expect(c.exportEnv().effective()).toEqual({ LOG_STDERR: 'info' });
    const lint = c.lint();
    expect(lint.map((d) => d.code)).toEqual(['W_UNKNOWN_VARIABLE']);
    expect(lint[0]?.variable).toBe('LOG_1');
  });

  it('a builder is immutable and loads many environments', () => {
    const base = Config.builder().available({ stderr: [], 'my-file': ['path'] });
    const withSeparator = base.separator('.');
    expect(withSeparator).not.toBe(base);

    const env = {
      LOG_SINKS: 'my_file',
      LOG_MY_FILE: 'warning, app=debug',
      LOG_MY_FILE_PATH: '/tmp/x',
    };
    const flat = base.build(env);
    const hierarchy = withSeparator.build(env);
    expect(flat.options('my-file')).toEqual({ path: '/tmp/x' });
    expect(allows(flat, 'my_file', 'app.db', Level.Debug)).toBe(false);
    expect(allows(hierarchy, 'my_file', 'app.db', Level.Debug)).toBe(true);

    expect(base.build({ LOG_SINKS: 'stderr' }).sinks()).toEqual(['stderr']);
  });

  describe('the process environment', () => {
    const env = (globalThis as { process?: { env: Record<string, string | undefined> } }).process
      ?.env;
    afterEach(() => {
      if (env !== undefined) delete env.LOG_STDERR;
    });

    it('fromEnv() is the builder with its defaults', () => {
      if (env === undefined) return;
      env.LOG_STDERR = 'info, app=debug';
      expect(Config.fromEnv().exportEnv().effective()).toEqual(
        Config.builder().build().exportEnv().effective(),
      );
      expect(Config.fromEnv().exportEnv().effective().LOG_STDERR).toBe('info, app=debug');
    });
  });

  it('an invalid separator is refused when it is set', () => {
    expect(() => Config.builder().separator('a b')).toThrow(RangeError);
  });
});
