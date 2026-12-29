import { describe, expect, it } from 'vitest';
import { DiagnosticCode } from '../src/DiagnosticCode.js';
import type { Condition } from '../src/extension/Condition.js';
import { Diagnostics } from '../src/extension/Diagnostics.js';
import type { PatternsExtension } from '../src/extension/PatternsExtension.js';
import { PatternParser } from '../src/internal/PatternParser.js';

function codes(d: Diagnostics): string[] {
  return d.all().map((x) => x.code);
}

/** A Patterns profile that reads "~P" items whole and refuses the regex "bad". */
const patterns: PatternsExtension = {
  patterns: (text) => [[text.startsWith('!~'), text.replace(/^!?~/, '')]],
  template: (regex, negate, variable, d) => {
    if (regex === 'bad') {
      d.add(DiagnosticCode.InvalidRegex, variable, regex, 'Refused.');
      return undefined;
    }
    return { weight: () => 1, matches: () => !negate };
  },
};

describe('PatternParser', () => {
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

  it('items become vetoes and includes', () => {
    const parser = new PatternParser(new Diagnostics(), patterns);
    const vetoes: Condition[][][] = [];
    const includes: Condition[] = [];
    parser.item('!~^Health', 'LOG_TEST', vetoes, includes);
    parser.item('~^Saved', 'LOG_TEST', vetoes, includes);
    expect(vetoes).toHaveLength(1);
    expect(includes).toHaveLength(1);
  });

  it('an empty suffix is reported', () => {
    const d = new Diagnostics();
    const vetoes: Condition[][][] = [];
    const includes: Condition[] = [];
    new PatternParser(d, patterns).suffix('', 'LOG_TEST', vetoes, includes);
    expect(codes(d)).toEqual(['E_INVALID_ITEM']);
    expect(includes).toEqual([]);
  });

  it('a directive pattern that does not compile gives undefined', () => {
    const d = new Diagnostics();
    expect(new PatternParser(d, patterns).conditions([[false, 'bad']], 'LOG_TEST')).toBeUndefined();
    expect(codes(d)).toEqual(['E_INVALID_REGEX']);
  });
});
