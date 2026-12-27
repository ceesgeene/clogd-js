import { describe, expect, it } from 'vitest';
import { Scanner } from '../src/extension/Scanner.js';

describe('Scanner', () => {
  it('split skips brackets, braces and quotes', () => {
    expect(Scanner.split('warning, a[{f=1, g=2}]=debug, ~"x, y", b', ',')).toEqual([
      'warning',
      'a[{f=1, g=2}]=debug',
      '~"x, y"',
      'b',
    ]);
  });

  it('split keeps empty parts and list drops them', () => {
    expect(Scanner.split('a,,b', ',')).toEqual(['a', '', 'b']);
    expect(Scanner.list('a,,b')).toEqual(['a', 'b']);
  });

  it('split skips escaped quotes', () => {
    expect(Scanner.split('[{q=~"a\\",b"}], c', ',')).toEqual(['[{q=~"a\\",b"}]', 'c']);
  });

  it('first and last at the top level', () => {
    expect(Scanner.first('a/b[/]/c', '/')).toBe(1);
    expect(Scanner.last('a/b[/]/c', '/')).toBe(6);
    expect(Scanner.first('[a=b]', '=')).toBeUndefined();
  });

  it('outside', () => {
    expect(Scanner.outside('a[{f=1}]"x"b')).toBe('ab');
  });

  it('blockStart is the bracket that matches the final one', () => {
    expect(Scanner.blockStart('a|b[req]{f=1}')).toBe(8);
    expect(Scanner.blockStart('a|b[req]')).toBe(3);
    expect(Scanner.blockStart('a[{f="]"}]')).toBe(1);
    expect(Scanner.blockStart('a|b')).toBeUndefined();
    expect(Scanner.blockStart('a[x]b')).toBeUndefined();
  });

  it('balanced', () => {
    expect(Scanner.balanced('a[{f="]"}]')).toBe(true);
    expect(Scanner.balanced('"a\\"b"')).toBe(true);
    expect(Scanner.balanced('a[{f=1]')).toBe(false);
    expect(Scanner.balanced('a[{f=1}')).toBe(false);
    expect(Scanner.balanced('"open')).toBe(false);
  });

  it('closingQuote skips escapes', () => {
    expect(Scanner.closingQuote('"a\\"b" c', 0)).toBe(5);
    expect(Scanner.closingQuote('"abc', 0)).toBeUndefined();
  });

  it('unquote turns only quote and backslash escapes back', () => {
    expect(Scanner.unquote('"name=\\"admin\\""')).toBe('name="admin"');
    expect(Scanner.unquote('"a\\\\b"')).toBe('a\\b');
    expect(Scanner.unquote('"\\d+"')).toBe('\\d+');
    expect(Scanner.unquote(' bare ')).toBe('bare');
  });

  it('stripComments drops whole comment lines only', () => {
    expect(Scanner.stripComments('# heading\na;\n  # indented\n  b # not a comment')).toBe(
      'a;\n  b # not a comment',
    );
  });

  it('offsets around characters outside the BMP', () => {
    expect(Scanner.split('😀a, b', ',')).toEqual(['😀a', 'b']);
  });
});
