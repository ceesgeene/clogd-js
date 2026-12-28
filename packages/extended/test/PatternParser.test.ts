import type { Condition } from '@clogd/core/extension';
import { Diagnostics } from '@clogd/core/extension';
import { describe, expect, it } from 'vitest';
import { PatternParser } from '../../core/src/internal/PatternParser.js';
import { PatternsProfile } from '../src/patterns/PatternsProfile.js';
import { TemplatePattern } from '../src/patterns/TemplatePattern.js';

function codes(d: Diagnostics): string[] {
  return d.all().map((x) => x.code);
}

describe('PatternParser, with the Patterns profile', () => {
  it('isItem', () => {
    expect(PatternParser.isItem('~"x"')).toBe(true);
    expect(PatternParser.isItem('!~x')).toBe(true);
    expect(PatternParser.isItem('user~x')).toBe(false);
    expect(PatternParser.isItem('!{f}')).toBe(false);
  });

  it('splitSuffix takes everything after the first top-level slash', () => {
    expect(PatternParser.splitSuffix('info,hyper=warn/^GET /api')).toEqual([
      'info,hyper=warn',
      '^GET /api',
    ]);
    expect(PatternParser.splitSuffix('a{p=~"/x"}')).toEqual(['a{p=~"/x"}', undefined]);
  });

  it('splitTarget keeps the negation', () => {
    expect(PatternParser.splitTarget('a[s]{f=v}!~P')).toEqual(['a[s]{f=v}', '!~P']);
    expect(PatternParser.splitTarget('user~"^Login"')).toEqual(['user', '~"^Login"']);
    expect(PatternParser.splitTarget('user')).toEqual(['user', undefined]);
  });

  it('parse reads quoted and bare patterns', () => {
    const parser = new PatternParser(new Diagnostics(), new PatternsProfile());
    expect(parser.parse('~"a, b" !~c~d', 'LOG_TEST')).toEqual([
      [false, 'a, b'],
      [true, 'c'],
      [false, 'd'],
    ]);
  });

  it('a bare pattern before a negation stops at the bang', () => {
    const parser = new PatternParser(new Diagnostics(), new PatternsProfile());
    expect(parser.parse('~a!~b', 'LOG_TEST')).toEqual([
      [false, 'a'],
      [true, 'b'],
    ]);
  });

  it('a quoted pattern with escapes', () => {
    const parser = new PatternParser(new Diagnostics(), new PatternsProfile());
    expect(parser.parse('~"name=\\"x\\""', 'LOG_TEST')).toEqual([[false, 'name="x"']]);
  });

  it('items become vetoes and includes', () => {
    const parser = new PatternParser(new Diagnostics(), new PatternsProfile());
    const vetoes: Condition[][][] = [];
    const includes: Condition[] = [];
    parser.item('!~"^Health"', 'LOG_TEST', vetoes, includes);
    parser.item('~"^Saved"', 'LOG_TEST', vetoes, includes);
    expect(vetoes).toHaveLength(1);
    expect(includes).toHaveLength(1);
    expect(includes[0]).toBeInstanceOf(TemplatePattern);
  });

  it('a pattern item with a level is reported', () => {
    const d = new Diagnostics();
    expect(
      new PatternParser(d, new PatternsProfile()).parse('~x=debug', 'LOG_TEST'),
    ).toBeUndefined();
    expect(codes(d)).toEqual(['E_INVALID_ITEM']);
  });

  it('an empty suffix is reported', () => {
    const d = new Diagnostics();
    const vetoes: Condition[][][] = [];
    const includes: Condition[] = [];
    new PatternParser(d, new PatternsProfile()).suffix('', 'LOG_TEST', vetoes, includes);
    expect(codes(d)).toEqual(['E_INVALID_ITEM']);
    expect(includes).toEqual([]);
  });

  it('a directive pattern that does not compile gives undefined', () => {
    const d = new Diagnostics();
    expect(
      new PatternParser(d, new PatternsProfile()).conditions([[false, '(?=x)']], 'LOG_TEST'),
    ).toBeUndefined();
    expect(codes(d)).toEqual(['E_INVALID_REGEX']);
  });
});
