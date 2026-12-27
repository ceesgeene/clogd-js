import { describe, expect, it } from 'vitest';
import { Name } from '../src/internal/Name.js';
import { Level } from '../src/Level.js';
import { Levels } from '../src/Levels.js';

describe('Name', () => {
  it('keys are lowercase with underscores', () => {
    expect(Name.key(' My-Sink ')).toBe('my_sink');
    expect(Name.key('MY-SINK')).toBe(Name.key('my_sink'));
  });

  it('keys keep Unicode spaces, which the grammar does not trim', () => {
    expect(Name.key('\u00a0x\t')).toBe('\u00a0x');
  });

  it.each([
    ['letters', 'stderr', true],
    ['digits after the first letter', 'loki2', true],
    ['single separators', 'audit_db_2', true],
    ['leading digit', '2loki', false],
    ['trailing separator', 'audit_', false],
    ['double separator', 'audit__db', false],
    ['non-ASCII', 'für', false],
    ['empty', '', false],
  ])('isValid: %s', (_, key, expected) => {
    expect(Name.isValid(key)).toBe(expected);
  });
});

describe('Level', () => {
  it.each([
    ['canonical', 'warning', Level.Warning],
    ['alias', 'warn', Level.Warning],
    ['any case', 'ERR', Level.Error],
    ['all', 'all', Level.Trace],
    ['fatal', 'fatal', Level.Emergency],
    ['none', 'none', Level.Off],
    ['unknown', 'loud', undefined],
    ['not an own property', 'constructor', undefined],
  ])('fromName: %s', (_, name, expected) => {
    expect(Level.fromName(name)).toBe(expected);
  });

  it('band', () => {
    expect(Level.band(14)).toBe(Level.Warning);
    expect(Level.band(30)).toBe(Level.Off);
    expect(Level.band(0)).toBe(Level.Trace);
    expect(Level.band(10)).toBe(Level.Notice);
    expect(Level.band(18)).toBe(Level.Critical);
    expect(Level.band(20)).toBe(Level.Alert);
    expect(Level.band(24)).toBe(Level.Emergency);
  });

  it('label', () => {
    expect(Level.label(Level.Warning)).toBe('warning');
    expect(Level.label(Level.Off)).toBe('off');
  });
});

describe('Levels', () => {
  it('the ceiling is the next canonical level', () => {
    const levels = new Levels({ fine: 7 });
    expect(levels.ceiling(Level.Warning)).toBe(Level.Error);
    expect(levels.ceiling(7)).toBe(Level.Info);
    expect(levels.ceiling(Level.Emergency)).toBe(Level.Off);
  });

  it('declared levels', () => {
    const levels = new Levels({ fine: 7 });
    expect(levels.severity('fine')).toBe(7);
    expect(levels.severity('warn')).toBe(Level.Warning);
    expect(levels.severity('finest')).toBeUndefined();
    expect(levels.name(Level.Warning)).toBe('warning');
  });

  it.each([
    ['not ASCII', { für: 7 }],
    ['canonical', { warn: 7 }],
    ['out of range', { loud: 25 }],
    ['not an integer', { fine: 7.5 }],
  ])('refuses a declared level that is %s', (_, custom) => {
    expect(() => new Levels(custom)).toThrow(RangeError);
  });
});
