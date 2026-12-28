import type { LogRecord } from '@clogd/core';
import { describe, expect, it } from 'vitest';
import { ArraySpans } from '../src/spans/ArraySpans.js';
import { RecordWithSpansField } from '../src/spans/RecordWithSpansField.js';

describe('spans', () => {
  it('none has no spans', () => {
    expect(ArraySpans.none().names()).toEqual([]);
  });

  it('from a name', () => {
    const spans = ArraySpans.fromValue('request');
    expect(spans.names()).toEqual(['request']);
    expect(spans.field(0, 'user')).toBeUndefined();
  });

  it('from a list of names', () => {
    expect(ArraySpans.fromValue(['db', 'request']).names()).toEqual(['db', 'request']);
  });

  it('from objects with fields, by depth', () => {
    const spans = ArraySpans.fromValue([
      { name: 'db', fields: { table: 'orders' } },
      { name: 'request', fields: { user: { id: 5 } } },
    ]);
    expect(spans.names()).toEqual(['db', 'request']);
    expect(spans.field(0, 'table')).toBe('orders');
    expect(spans.field(1, 'user.id')).toBe(5);
    expect(spans.field(2, 'user')).toBeUndefined();
  });

  it('repeated names keep their own fields', () => {
    const spans = ArraySpans.fromValue([
      { name: 'step', fields: { n: 2 } },
      { name: 'step', fields: { n: 1 } },
    ]);
    expect(spans.names()).toEqual(['step', 'step']);
    expect(spans.field(1, 'n')).toBe(1);
  });

  it('unusable values give no spans', () => {
    expect(ArraySpans.fromValue(null).names()).toEqual([]);
    expect(ArraySpans.fromValue(42).names()).toEqual([]);
    expect(ArraySpans.fromValue({ name: 'db' }).names()).toEqual([]);
  });

  it('RecordWithSpansField hides the field', () => {
    const fields: Record<string, unknown> = { span: ['db', 'request'], user: 5 };
    const inner: LogRecord = {
      channel: () => 'app',
      level: () => 9,
      message: () => '',
      template: () => undefined,
      field: (path) => fields[path],
    };
    const record = new RecordWithSpansField(inner, 'span');

    expect(record.spans().names()).toEqual(['db', 'request']);
    expect(record.field('span')).toBeUndefined();
    expect(record.field('user')).toBe(5);
    expect(record.channel()).toBe('app');
    expect(record.level()).toBe(9);
  });
});
