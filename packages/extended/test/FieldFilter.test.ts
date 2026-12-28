import { Diagnostics } from '@clogd/core/extension';
import { describe, expect, it } from 'vitest';
import { FieldFilter } from '../src/fields/FieldFilter.js';

function dig(fields: Record<string, unknown>, path: string): unknown {
  let value: unknown = fields;
  for (const key of path.split('.')) {
    if (typeof value !== 'object' || value === null || !Object.hasOwn(value, key)) {
      return undefined;
    }
    value = (value as Record<string, unknown>)[key];
  }
  return value;
}

describe('FieldFilter', () => {
  it.each<[string, string, Record<string, unknown>, boolean]>([
    ['present', 'f', { f: 'x' }, true],
    ['present: empty string is missing', 'f', { f: '' }, false],
    ['present: null is missing', 'f', { f: null }, false],
    ['absent', '!f', {}, true],
    ['absent: present field', '!f', { f: 'x' }, false],
    ['equals one alternative', 'f=a|b', { f: 'b' }, true],
    ['equals with a glob', 'f=web*', { f: 'webform' }, true],
    ['equals: missing field fails', 'f=a', {}, false],
    ['not equals', 'f!=a|b', { f: 'c' }, true],
    ['not equals: missing field fails', 'f!=a', {}, false],
    ['optional not equals: missing field passes', '?f!=a', {}, true],
    ['optional is local to its filter', '?f=a', { f: 'b' }, false],
    ['regex, unanchored', 'f=~"dead"', { f: 'a deadlock' }, true],
    ['negated regex', 'f!~"^10\\."', { f: '8.8.8.8' }, true],
    ['quoted value with an escaped quote', 'f="a\\"b"', { f: 'a"b' }, true],
    ['boolean as true', 'f=true', { f: true }, true],
    ['number as its decimal string', 'f=500', { f: 500 }, true],
    ['a decimal as its decimal string', 'f=2.5', { f: 2.5 }, true],
    ['a bigint as its decimal string', 'f=500', { f: 500n }, true],
    ['non-scalar always fails', 'f=a', { f: ['a'] }, false],
    ['an object always fails', 'f=*', { f: { a: 1 } }, false],
    ['greater or equal', 'f>=500', { f: 503 }, true],
    ['greater or equal: numeric string', 'f>=500', { f: '502' }, true],
    ['numeric string with spaces', 'f>=500', { f: ' 502 ' }, true],
    ['numeric string with an exponent', 'f>=500', { f: '5e2' }, true],
    ['numeric string with a leading dot', 'f<1', { f: '.5' }, true],
    ['hexadecimal text is not a number', 'f>1', { f: '0x10' }, false],
    ['less than: negative decimal', 'f<-0.5', { f: -1 }, true],
    ['comparison: text never matches', 'f>1', { f: 'slow' }, false],
    ['comparison: booleans are not numbers', 'f>0', { f: true }, false],
    ['optional comparison: missing passes', '?f>1', {}, true],
    ['dotted path', 'user.id=5', { user: { id: 5 } }, true],
    ['range: inside', 'f=500..599', { f: 503 }, true],
    ['range: both ends included', 'f=500..599', { f: 599 }, true],
    ['range: outside', 'f=500..599', { f: 600 }, false],
    ['range: numeric string', 'f=500..599', { f: '502' }, true],
    ['range: decimals', 'f=0.5..2.5', { f: 2.5 }, true],
    ['range among alternatives', 'f=200..299|304', { f: 304 }, true],
    ['not in range', 'f!=200..299', { f: 404 }, true],
    ['not in range: inside fails', 'f!=200..299', { f: 204 }, false],
    ['range: text never matches', 'f=1..5', { f: 'slow' }, false],
    ['range: booleans are not numbers', 'f=0..1', { f: true }, false],
    ['quoted range is text', 'f="500..599"', { f: '500..599' }, true],
    ['quoted range does not compare numbers', 'f="500..599"', { f: 503 }, false],
    ['non-numeric ends are text', 'f=1.2..3a', { f: '1.2..3a' }, true],
  ])('%s', (_, text, fields, expected) => {
    const d = new Diagnostics();
    const filter = FieldFilter.parse(text, 'LOG_TEST', d);
    expect(filter, d.all().join('\n')).toBeDefined();
    expect(filter?.matches((path) => dig(fields, path))).toBe(expected);
  });

  it.each([
    ['optional without a comparison', '?f', 'E_INVALID_FIELD_FILTER'],
    ['negated optional', '!?f', 'E_INVALID_FIELD_FILTER'],
    ['leading ! with a comparison', '!f=x', 'E_INVALID_FIELD_FILTER'],
    ['comparison with text', 'status>=high', 'E_INVALID_FIELD_FILTER'],
    ['empty', '', 'E_INVALID_FIELD_FILTER'],
    ['regex outside the subset', 'f=~"(?=x)"', 'E_INVALID_REGEX'],
    ['inverted range', 'f=599..500', 'E_INVALID_FIELD_FILTER'],
  ])('reports an invalid filter: %s', (_, text, code) => {
    const d = new Diagnostics();
    expect(FieldFilter.parse(text, 'LOG_TEST', d)).toBeUndefined();
    expect(d.all().map((x) => x.code)).toEqual([code]);
  });
});
