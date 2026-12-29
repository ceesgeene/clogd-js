import { Diagnostics } from '@clogd/core/extension';
import { describe, expect, it } from 'vitest';
import { PatternSyntax } from '../src/patterns/PatternSyntax.js';

function codes(d: Diagnostics): string[] {
  return d.all().map((x) => x.code);
}

describe('PatternSyntax', () => {
  it('reads quoted and bare patterns', () => {
    expect(PatternSyntax.read('~"a, b" !~c~d', 'LOG_TEST', new Diagnostics())).toEqual([
      [false, 'a, b'],
      [true, 'c'],
      [false, 'd'],
    ]);
  });

  it('a bare pattern before a negation stops at the bang', () => {
    expect(PatternSyntax.read('~a!~b', 'LOG_TEST', new Diagnostics())).toEqual([
      [false, 'a'],
      [true, 'b'],
    ]);
  });

  it('a quoted pattern with escapes', () => {
    expect(PatternSyntax.read('~"name=\\"x\\""', 'LOG_TEST', new Diagnostics())).toEqual([
      [false, 'name="x"'],
    ]);
  });

  it('a pattern item with a level is reported', () => {
    const d = new Diagnostics();
    expect(PatternSyntax.read('~x=debug', 'LOG_TEST', d)).toBeUndefined();
    expect(codes(d)).toEqual(['E_INVALID_ITEM']);
  });

  it('an empty pattern is reported', () => {
    const d = new Diagnostics();
    expect(PatternSyntax.read('~""', 'LOG_TEST', d)).toBeUndefined();
    expect(codes(d)).toEqual(['E_INVALID_ITEM']);
  });
});
