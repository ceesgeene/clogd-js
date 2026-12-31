import { Config, OnError } from '@clogd/core';
import { Diagnostics } from '@clogd/core/extension';
import { describe, expect, it } from 'vitest';
import { Profiles } from '../src/Profiles.js';
import { Dialect } from '../src/regex/Dialect.js';
import { Pattern } from '../src/regex/Pattern.js';

function regex(pattern: string, dialect: Dialect = Dialect.Portable): RegExp {
  const compiled = Pattern.compile(pattern, dialect);
  if (typeof compiled === 'string') {
    throw new Error(`${pattern} ${compiled}`);
  }
  return compiled;
}

/** RegExp modifiers, (?i:…), arrived in Node 23. */
const modifiers = (() => {
  try {
    // Built at run time: a literal would fail to load on an engine without modifiers.
    new RegExp(['(?i', ':a)'].join(''), 'u');
    return true;
  } catch {
    return false;
  }
})();

describe('Pattern: the RE2-compatible subset as a RegExp', () => {
  it.each([
    ['unanchored', 'health', 'GET /health', true],
    ['a leading flag', '(?i)^deprecated', 'Deprecated: x', true],
    ['two leading flags', '(?i)(?s)a.b', 'A\nB', true],
    ['a named group', '^(?P<verb>GET|POST) ', 'GET /', true],
    ['literal braces', '^{method} {path}$', '{method} {path}', true],
    ['a quantifier', '^a{2,3}$', 'aaa', true],
    ['a literal closing bracket', 'a]', 'a]', true],
    ['a closing bracket first in a class', '^[]a]+$', ']a]', true],
    ['escaped punctuation', '^a\\-b\\#c\\:d$', 'a-b#c:d', true],
    ['an escaped hyphen in a class', '^[a\\-z]$', '-', true],
    ['a POSIX class', '^[[:digit:]]+$', '2026', true],
    ['a POSIX class with more', '^[[:alpha:]_]+$', 'a_b', true],
    ['start of text', '\\Aa', 'a', true],
    ['start of text is not a line start', '(?m)\\Ab', 'a\nb', false],
    ['end of text', 'b\\z', 'ab', true],
    ['a code point', '\\x{263A}', '☺', true],
    ['a one-letter property', '^\\pL+$', 'Café', true],
    ['a property', '^\\p{L}+$', 'Café', true],
    ['a script property', '^\\p{Script=Greek}+$', 'λόγος', true],
    ['a script, as RE2 names it', '^\\p{Greek}+$', 'λόγος', true],
    ['dot is one code point', '^.$', '😀', true],
    ['\\d is ASCII', '^\\d$', '٣', false],
    ['anchored by the pattern', '^Deprecated', 'User deprecated', false],
    ['alternation', 'timeout|deadlock', 'Lock wait: deadlock found', true],
    ['a tilde is an ordinary character', 'a~b', 'xa~by', true],
    ['an escaped tilde', 'a\\~b', 'a~b', true],
    ['unicode', '^caf.$', 'café', true],
  ])('%s', (_, pattern, text, expected) => {
    expect(regex(pattern).test(text)).toBe(expected);
  });

  it.runIf(modifiers)('a flag later in a pattern holds to the end of its group', () => {
    expect(regex('a(?i)b').test('aB')).toBe(true);
    expect(regex('a(?i)b').test('AB')).toBe(false);
    expect(regex('(a(?i)b)c').test('aBc')).toBe(true);
    expect(regex('(a(?i)b)c').test('aBC')).toBe(false);
  });

  it.each([
    ['outside the subset', '(?=x)', 'lookaround'],
    ['ungreedy', '(?U)a+', 'JavaScript has no equivalent'],
    ['a quoted literal', '\\Qa.b\\E', 'JavaScript has no equivalent'],
    ['a negated POSIX class', '[[:^digit:]]', 'JavaScript has no equivalent'],
    ['does not compile', 'a(', 'does not compile'],
  ])('refused: %s', (_, pattern, reason) => {
    expect(Pattern.compile(pattern)).toContain(reason);
  });

  it('Native is RegExp as is: no subset check, no translation', () => {
    expect(regex('a(?=b)', Dialect.Native).test('ab')).toBe(true);
    expect(Pattern.compile('(?i)a', Dialect.Native)).toBe('does not compile');
  });

  it('load() reports E_INVALID_REGEX, and in Native a lint for patterns outside the subset', () => {
    const d = new Diagnostics();
    expect(Pattern.load('(?=x)', Dialect.Portable, 'LOG_STDERR', d)).toBeUndefined();
    expect(Pattern.load('a(?=b)', Dialect.Native, 'LOG_STDERR', d)).toBeInstanceOf(RegExp);
    expect(d.all().map((x) => x.code)).toEqual(['E_INVALID_REGEX']);
    expect(d.linted().map((x) => x.code)).toEqual(['W_NONPORTABLE_REGEX']);
  });

  it('Native lints nonportable patterns, in field filters too', () => {
    const config = Config.load({
      extensions: Profiles.all(Dialect.Native),
      onError: OnError.Throw,
      env: {
        LOG_STDERR: 'info, !~"a(?=b)", app{path=~"^/admin(?!/login)"}=debug, !~"plain"',
        LOG_STDER: 'x',
      },
    });
    expect(config.diagnostics()).toEqual([]);
    expect(config.lint().map((d) => [d.code, d.text])).toEqual([
      ['W_NONPORTABLE_REGEX', 'a(?=b)'],
      ['W_NONPORTABLE_REGEX', '^/admin(?!/login)'],
      ['W_UNKNOWN_VARIABLE', ''],
    ]);
  });

  it('Portable never lints regexes', () => {
    const config = Config.load({
      extensions: Profiles.all(),
      env: { LOG_STDERR: 'info, !~"plain"' },
    });
    expect(config.lint()).toEqual([]);
  });
});
