import { describe, expect, it } from 'vitest';
import { Config } from '../src/Config.js';

describe('EnvExport: the three forms; the vectors check that each loads back the same', () => {
  it('effective() holds only what took effect', () => {
    const exported = Config.builder()
      .build({ LOG_SINKS: 'stderr', LOG_STDERR: 'info', LOG_DBLOG: 'error' })
      .exportEnv();
    expect(exported.effective()).toEqual({ LOG_SINKS: 'stderr', LOG_STDERR: 'info' });
  });

  it('expanded() folds LOG and LOG_LEVEL into one variable per sink and group', () => {
    const exported = Config.builder()
      .build({
        LOG_LEVEL: 'notice',
        LOG: '*: @noise; stderr: info, php=error',
        LOG_GROUP_NOISE: 'cron=off',
      })
      .exportEnv();
    expect(Object.entries(exported.expanded())).toEqual([
      ['LOG_GROUP_NOISE', 'cron=off'],
      ['LOG_SINKS', 'stderr'],
      ['LOG_STDERR', 'info, @noise, php=error'],
    ]);
  });

  it('compact() folds sinks and groups into sections', () => {
    const exported = Config.builder()
      .build({ LOG_SINKS: 'stderr', LOG_STDERR: 'info, @noise', LOG_GROUP_NOISE: 'cron=off' })
      .exportEnv();
    expect(exported.compact()).toEqual({ LOG: 'stderr: info, @noise; @noise: cron=off' });
  });

  it('compact() keeps a variable that has a default', () => {
    const exported = Config.builder()
      .defaults({ STDERR: 'debug' })
      .build({ LOG_STDERR: 'error' })
      .exportEnv();
    expect(exported.compact()).toEqual({ LOG_STDERR: 'error' });
  });

  it('a /regex suffix becomes a quoted pattern item, escaped', () => {
    const exported = Config.builder()
      .onError('drop')
      .build({ LOG_STDERR: 'info, hyper=warn/a"b\\d' })
      .exportEnv();
    expect(exported.expanded().LOG_STDERR).toBe('info, hyper=warn, ~"a\\"b\\\\d"');
  });
});
