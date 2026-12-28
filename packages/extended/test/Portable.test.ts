import { describe, expect, it } from 'vitest';
import { Portable } from '../src/regex/Portable.js';

describe('Portable: the RE2-compatible subset', () => {
  it.each([
    ['backreference', '(a)\\1'],
    ['named backreference', '(?P<x>a)\\k<x>'],
    ['lookahead', 'a(?=b)'],
    ['negative lookahead', 'a(?!b)'],
    ['lookbehind', '(?<=a)b'],
    ['negative lookbehind', '(?<!a)b'],
    ['atomic group', '(?>a+)b'],
    ['recursion', '(a(?R)?b)'],
    ['conditional', '(a)?(?(1)b|c)'],
    ['possessive quantifier', 'a++b'],
    ['class intersection', '[a&&b]'],
    ['class difference', '[a--b]'],
    ['class symmetric difference', '[a~~b]'],
    ['start of word', '\\<word'],
    ['end of word', 'word\\>'],
  ])('outside: %s', (_, pattern) => {
    expect(Portable.violation(pattern)).toBeDefined();
  });

  it.each([
    ['plain', '^health [0-9]+$'],
    ['inline flags', '(?i)deprecated'],
    ['named group', '(?P<x>a)'],
    ['non-capturing group', '(?:a|b)'],
    ['word boundary', '\\bping\\b'],
    ['backreference syntax inside a class', '[\\1]'],
    ['single operator characters in a class', '[a&b-c~d]'],
    ['a range', '[a-z]'],
    ['escaped operators in a class', '[a\\-\\-b]'],
    ['angle brackets in a class', '[<>]'],
    ['a closing bracket first in a class', '[]&]'],
    ['a property, repeated', '\\p{L}+'],
    ['a code point, repeated', '\\x{263A}+'],
  ])('inside: %s', (_, pattern) => {
    expect(Portable.violation(pattern)).toBeUndefined();
  });

  it('does not check that the pattern compiles', () => {
    expect(Portable.violation('(a')).toBeUndefined();
  });
});
