import { describe, expect, it } from 'vitest';
import { Variables } from '../src/internal/Variables.js';

describe('Variables: the sources of one load', () => {
  it('the environment beats defaults', () => {
    const vars = new Variables(
      'log_',
      { STDERR: 'info', FILE: 'off', '': 'stderr: debug' },
      { LOG_STDERR: 'debug', log_file: '', OTHER: 'x' },
    );
    expect(vars.prefix).toBe('LOG_');
    expect(vars.compact).toBe('LOG');
    expect(vars.get('STDERR')).toBe('debug');
    expect(vars.get('FILE')).toBe('off'); // an empty value brings the default back
    expect(vars.get('')).toBe('stderr: debug');
    expect(vars.get('OTHER')).toBeUndefined();
    expect([...vars.defaulted()]).toEqual(['LOG_STDERR', 'LOG_FILE', 'LOG']); // names with a default, in order
  });

  it('an empty value unsets, except for pattern variables', () => {
    const vars = new Variables(
      'LOG_',
      { STDERR: 'info' },
      { LOG_STDERR: '', LOG_STDERR_EXCLUDE: '' },
    );
    expect(vars.get('STDERR')).toBe('info');
    expect([...vars.withPrefix('STDERR_EXCLUDE')]).toEqual([['STDERR_EXCLUDE', '']]);
  });

  it('only unread variables are linted', () => {
    const vars = new Variables(
      'LOG_',
      { FILE: 'info' },
      { LOG_STDERR: 'debug', LOG_STDER: 'debug', LOG: 'x: y', LOG_UNSET: undefined },
    );
    vars.get('STDERR');
    vars.get('MISSING');
    expect(vars.effective()).toEqual({ LOG_STDERR: 'debug' });
    expect(vars.unread()).toEqual(['LOG', 'LOG_STDER']); // defaults are never linted
    expect(vars.display('')).toBe('LOG');
    expect(vars.display('GROUP_NOISE')).toBe('LOG_GROUP_NOISE');
  });

  it('a number-like name keeps its place', () => {
    const vars = new Variables('LOG_', {}, { LOG_STDERR: 'info', LOG_1: 'debug' });
    expect(vars.unread()).toEqual(['LOG_1', 'LOG_STDERR']);
    expect(vars.get('1')).toBe('debug');
  });
});
