import { Config, type Env } from '@clogd/core';
import { Profiles } from '@clogd/extended';
import { type DestinationStream, pino } from 'pino';
import { describe, expect, it } from 'vitest';
import { type ClogdPinoOptions, clogd, fromPino, toPino } from '../src/index.js';

/** A logger named "app" on the stderr sink's filter, and the records it writes. */
function logger(env: Env, options: ClogdPinoOptions & { nestedKey?: string } = {}) {
  const lines: Record<string, unknown>[] = [];
  const stream: DestinationStream = { write: (line: string) => void lines.push(JSON.parse(line)) };
  const filter = Config.builder()
    .extensions(Profiles.all())
    .separator('.')
    .build(env)
    .filter('stderr');
  const { nestedKey, ...clogdOptions } = options;
  const log = pino(
    { name: 'app', ...(nestedKey ? { nestedKey } : {}), ...clogd(filter, clogdOptions) },
    stream,
  );
  return { log, lines, msgs: () => lines.map((l) => l.msg) };
}

describe('clogd()', () => {
  it('filters by level per channel, children included', () => {
    const { log, msgs } = logger({ LOG_STDERR: 'warning, db=debug' });
    expect(log.level).toBe('debug');
    log.info('app info');
    log.warn('app warn');
    const db = log.child({ name: 'db' });
    db.debug('db debug');
    db.child({ name: 'db.pool' }).debug('pool debug'); // the channel hierarchy
    db.trace('db trace');
    expect(msgs()).toEqual(['app warn', 'db debug', 'pool debug']);
  });

  it('is silent for a sink that is not active or passes nothing', () => {
    expect(clogd(undefined)).toEqual({ level: 'silent' });
    const { log, lines } = logger({ LOG_STDERR: 'off' });
    expect(log.level).toBe('silent');
    log.fatal('never');
    expect(lines).toEqual([]);
  });

  it('follows setBindings() to a new channel', () => {
    const { log, msgs } = logger({ LOG_STDERR: 'error, jobs=info' });
    const child = log.child({ name: 'web' });
    child.info('as web');
    child.setBindings({ name: 'jobs' });
    child.info('as jobs');
    expect(msgs()).toEqual(['as jobs']);
  });

  it('reads the channel from another binding', () => {
    const { log, msgs } = logger({ LOG_STDERR: 'error, billing=info' }, { channelKey: 'module' });
    log.info('no module');
    log.child({ module: 'billing' }).info('billing');
    expect(msgs()).toEqual(['billing']);
  });

  it('gives field filters the merging object, then the bindings', () => {
    const { log, msgs } = logger({ LOG_STDERR: 'warning, app{user.id=1}=debug, !{bot=true}' });
    log.debug({ user: { id: 1 } }, 'user 1');
    log.debug({ 'user.id': 1 }, 'flat key');
    log.debug({ user: { id: 2 } }, 'user 2');
    log.child({ user: { id: 1 } }).debug('bound user 1');
    log.warn({ bot: true }, 'bot');
    log.child({ bot: true }).warn('bound bot');
    log.warn('plain');
    expect(msgs()).toEqual(['user 1', 'flat key', 'bound user 1', 'plain']);
  });

  it('puts an Error under the error key, with its message', () => {
    const { log, msgs } = logger({ LOG_STDERR: 'error, !{err.message="ignore me"}, !~"^noise"' });
    log.error(new Error('ignore me'));
    log.error(new Error('real'));
    log.error(new Error('real'), 'noise from the message argument');
    expect(msgs()).toEqual(['real']);
  });

  it('puts the merging object under the nested key', () => {
    const { log, msgs } = logger(
      { LOG_STDERR: 'warning, !{payload.secret=true}' },
      { nestedKey: 'payload' },
    );
    log.warn({ secret: true }, 'hidden');
    log.warn({ secret: false }, 'shown');
    expect(msgs()).toEqual(['shown']);
  });

  it('matches patterns on the template, before interpolation', () => {
    const { log, msgs } = logger({
      LOG_STDERR: 'warning, app~"^Login"=info, !~"^Health check"',
    });
    log.info('Login by %s', 'ann');
    log.info('%s logged in', 'Login-bot'); // the message starts with Login, the template not
    log.info({ msg: 'Login from the merging object' });
    log.info('Logout by %s', 'ann');
    log.warn('Health check %d ok', 3);
    expect(msgs()).toEqual(['Login by ann', 'Login from the merging object']);
    expect(log.level).toBe('info');
  });
});

describe('levels', () => {
  it('maps Pino levels onto the CLOGD scale', () => {
    expect([5, 10, 20, 30, 35, 40, 50, 60, 70].map(fromPino)).toEqual([
      1, 1, 5, 9, 9, 13, 17, 21, 21,
    ]);
  });

  it('picks the lowest Pino level that reaches a severity', () => {
    expect([1, 5, 9, 10, 13, 17, 18, 21, 22].map(toPino)).toEqual([
      'trace',
      'debug',
      'info',
      'warn',
      'warn',
      'error',
      'fatal',
      'fatal',
      'silent',
    ]);
  });
});
