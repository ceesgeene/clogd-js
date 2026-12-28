import { inspect } from 'node:util';
import { describe, expect, it } from 'vitest';
import { Config } from '../src/Config.js';
import type { ConfigBuilder } from '../src/ConfigBuilder.js';
import { EnvExport } from '../src/EnvExport.js';
import { SinkOption } from '../src/SinkOption.js';

const DSN = 'https://key@sentry.example/1';

function builder(): ConfigBuilder {
  return Config.builder()
    .available({ stderr: ['format'], sentry: [SinkOption.secret('dsn')] })
    .defaults({ SENTRY_DSN: DSN });
}

function config(): Config {
  return builder().build({
    LOG_SINKS: 'stderr,sentry',
    LOG_STDERR_FORMAT: 'json',
    LOG_SENTRY: 'error',
  });
}

describe('secret sink options: the adapter gets the value, people never see it', () => {
  it('the adapter gets the value', () => {
    expect(config().options('sentry')).toEqual({ dsn: DSN });
    expect(config().options('stderr')).toEqual({ format: 'json' });
  });

  it('exports keep the value and redacted exports mask it', () => {
    const exported = config().exportEnv();
    expect(exported.effective().LOG_SENTRY_DSN).toBe(DSN);

    const redacted = exported.redacted();
    for (const [form, env] of Object.entries({
      effective: redacted.effective(),
      expanded: redacted.expanded(),
      compact: redacted.compact(),
    })) {
      expect(env.LOG_SENTRY_DSN, form).toBe(EnvExport.REDACTED);
      expect(env.LOG_STDERR_FORMAT, form).toBe('json'); // a plain option stays
    }
  });

  it.each([
    ['ConfigBuilder', builder],
    ['Config', config],
    ['EnvExport', () => config().exportEnv()],
  ])('debug output and JSON of %s never show the value', (name, make) => {
    const object = make();
    for (const [how, text] of [
      ['console.log', inspect(object, { depth: Number.POSITIVE_INFINITY })],
      ['JSON.stringify', JSON.stringify(object)],
    ]) {
      expect(text, `${name}, ${how}`).not.toContain(DSN);
      expect(text, `${name}, ${how}`).toContain(EnvExport.REDACTED);
    }
    expect(inspect(object)).toContain(`[${name}]`);
  });
});
