import { describe, expect, it } from 'vitest';
import { Glob } from '../src/extension/Glob.js';

describe('Glob', () => {
  it.each([
    ['star matches any run', 'webform_*', 'webform_submission', true],
    ['star matches nothing', 'webform_*', 'webform_', true],
    ['question mark is one character', 'cr?n', 'cron', true],
    ['question mark is not zero characters', 'cr?n', 'crn', false],
    ['anchored at the start', 'cron', 'ultimate_cron', false],
    ['anchored at the end', 'cron*', 'my_cron', false],
    ['case-sensitive', 'Cron', 'cron', false],
    ['dot is literal', 'a.b', 'axb', false],
    ['slash is literal', 'a/*', 'a/b/c', true],
    ['bracket is literal', '[x]', '[x]', true],
    ['one code point, not one byte', 'caf?', 'café', true],
    ['one code point, not one UTF-16 unit', 'x?', 'x😀', true],
    ['regex characters are literal', 'a+b', 'a+b', true],
    ['a hyphen is literal', 'a-*', 'a-b', true],
    ['star matches line breaks', 'a*', 'a\nb', true],
  ])('%s', (_, glob, value, expected) => {
    expect(Glob.matches(glob, value)).toBe(expected);
  });

  it('isGlob', () => {
    expect(Glob.isGlob('a*')).toBe(true);
    expect(Glob.isGlob('a?')).toBe(true);
    expect(Glob.isGlob('a[b]')).toBe(false);
  });

  it('counts code points for rule selection', () => {
    expect(Glob.prefixLength('café*x')).toBe(4);
    expect(Glob.prefixLength('cron')).toBe(4);
    expect(Glob.literalCount('a*b?😀')).toBe(3);
  });

  it('nameMatches: a name covers its descendants with a separator', () => {
    expect(Glob.nameMatches('app', false, 'app.db', '.')).toBe(true);
    expect(Glob.nameMatches('app', false, 'app.', '.')).toBe(false);
    expect(Glob.nameMatches('app', false, 'app.db', undefined)).toBe(false);
    expect(Glob.nameMatches('app*', true, 'app.db', '.')).toBe(false); // quoted: never a glob
    expect(Glob.nameMatches('app*', false, 'app.db', '.')).toBe(true);
  });
});
