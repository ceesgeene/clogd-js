import { inspect } from 'node:util';
import { describe, expect, it } from 'vitest';
import { Config } from '../src/Config.js';
import { EnvExport } from '../src/EnvExport.js';
import { SinkOption } from '../src/SinkOption.js';

const DSN = 'https://key@sentry.example/1';

function codes(config: Config): string[] {
  return config.diagnostics().map((d) => d.code);
}

describe('sink families: a name with * or ? in available() covers every active sink it matches', () => {
  it('the environment adds sinks of one kind', () => {
    const config = Config.builder()
      .available({
        stderr: [],
        file_app: ['path', 'rotate'], // its own entry wins over the family
        'file_*': ['path'],
        'file_a*': ['path', 'mode'], // after file_*: never chosen
      })
      .onError('drop')
      .build({
        LOG_SINKS: 'stderr,file_errors,file_audit,file_app,syslog',
        LOG_FILE_ERRORS_PATH: '/var/log/errors.log',
        LOG_FILE_AUDIT_PATH: '/var/log/audit.log',
        LOG_FILE_AUDIT_MODE: '0600',
        LOG_FILE_APP_PATH: '/var/log/app.log',
        LOG_FILE_APP_ROTATE: 'daily',
      });
    expect(config.sinks()).toEqual(['stderr', 'file_errors', 'file_audit', 'file_app']);
    expect(codes(config)).toEqual(['W_UNKNOWN_SINK']);
    expect(config.options('file_errors')).toEqual({ path: '/var/log/errors.log' });
    expect(config.options('file_audit')).toEqual({ path: '/var/log/audit.log' });
    expect(config.options('file_app')).toEqual({ path: '/var/log/app.log', rotate: 'daily' });
  });

  it('a family never makes a reserved word a sink', () => {
    const config = Config.builder()
      .available({ '*': [] })
      .onError('drop')
      .build({ LOG_SINKS: 'stderr,level,include_x' });
    expect(config.sinks()).toEqual(['stderr']);
    expect(codes(config)).toEqual(['E_RESERVED_SINK', 'E_RESERVED_SINK']);
  });

  it('a secret option of a family is masked', () => {
    const builder = Config.builder()
      .available({ 'sentry_*': [SinkOption.secret('dsn')] })
      .defaults({ SENTRY_US_DSN: DSN });
    expect(inspect(builder, { depth: Number.POSITIVE_INFINITY })).not.toContain(DSN);

    const config = builder.build({ LOG_SINKS: 'sentry_eu', LOG_SENTRY_EU_DSN: DSN });
    expect(config.options('sentry_eu')).toEqual({ dsn: DSN });
    expect(inspect(config, { depth: Number.POSITIVE_INFINITY })).not.toContain(DSN);
    expect(config.exportEnv().redacted().effective().LOG_SENTRY_EU_DSN).toBe(EnvExport.REDACTED);
  });
});
