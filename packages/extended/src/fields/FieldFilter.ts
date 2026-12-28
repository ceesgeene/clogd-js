import { DiagnosticCode } from '@clogd/core';
import {
  type Condition,
  type Diagnostics,
  Glob,
  type Lookup,
  Scanner,
} from '@clogd/core/extension';
import { numberOf, textOf, trim } from '../internal/text.js';
import { Dialect } from '../regex/Dialect.js';
import { Pattern } from '../regex/Pattern.js';
import { FilterOp } from './FilterOp.js';

type Operator = '<' | '<=' | '>' | '>=';

/** An exact or glob value, or a numeric range [min, max], both ends included. */
type Value = string | readonly [number, number];

/** What a filter compares with, by FilterOp. */
type Values =
  | { op: typeof FilterOp.Present }
  | { op: typeof FilterOp.Equals; values: readonly Value[] }
  | { op: typeof FilterOp.Regex; regex: RegExp; pattern: string }
  | { op: typeof FilterOp.Compare; operator: Operator; limit: number };

const FILTER =
  /^[ \t\n\r\v\f]*([!?]?)[ \t\n\r\v\f]*([^=!~?<> \t\n\r\v\f][^=!~<>]*?)[ \t\n\r\v\f]*(?:(=~|!~|!=|<=|>=|=|<|>)(.*))?$/s;

/**
 * One filter inside a field block.
 *
 * f, !f, f=a|b*, f=500..599, f!=a, f=~"re" and f!~"re", each comparison optionally prefixed with
 * "?" (a missing field then counts as a match).
 */
export class FieldFilter implements Condition {
  private constructor(
    readonly field: string,
    private readonly test: Values,
    private readonly negate: boolean,
    private readonly optional: boolean,
  ) {}

  /** Returns the weight in rule selection: one. */
  weight(): number {
    return 1;
  }

  /** Returns undefined after a diagnostic. */
  static parse(
    text: string,
    variable: string,
    d: Diagnostics,
    dialect: Dialect = Dialect.Portable,
  ): FieldFilter | undefined {
    const m = FILTER.exec(text);
    if (m === null) {
      d.add(DiagnosticCode.InvalidFieldFilter, variable, text, 'Malformed field filter.');
      return undefined;
    }
    const prefix = m[1] ?? '';
    const field = m[2] ?? '';
    const op = m[3] ?? '';
    const value = trim(m[4] ?? '');

    if (op === '') {
      if (prefix === '?') {
        d.add(DiagnosticCode.InvalidFieldFilter, variable, text, '"?" needs a comparison.');
        return undefined;
      }
      return new FieldFilter(field, { op: FilterOp.Present }, prefix === '!', false);
    }
    if (prefix === '!') {
      d.add(
        DiagnosticCode.InvalidFieldFilter,
        variable,
        text,
        'Use != or !~ instead of a leading "!".',
      );
      return undefined;
    }
    if (op === '=~' || op === '!~') {
      return FieldFilter.pattern(
        field,
        Scanner.unquote(value),
        op === '!~',
        prefix === '?',
        variable,
        d,
        dialect,
      );
    }
    if (op === '<' || op === '<=' || op === '>' || op === '>=') {
      if (!/^-?\d+(\.\d+)?$/.test(value)) {
        d.add(
          DiagnosticCode.InvalidFieldFilter,
          variable,
          text,
          'Compare with a number, such as 500 or 0.25.',
        );
        return undefined;
      }
      return new FieldFilter(
        field,
        { op: FilterOp.Compare, operator: op, limit: Number(value) },
        false,
        prefix === '?',
      );
    }

    const values: Value[] = [];
    for (const part of Scanner.split(value, '|')) {
      // A bare "min..max" of two numbers is a numeric range, both ends included; quoted, it is text.
      const r = /^(-?\d+(?:\.\d+)?)\.\.(-?\d+(?:\.\d+)?)$/.exec(trim(part));
      if (r !== null) {
        const [min, max] = [Number(r[1]), Number(r[2])];
        if (min > max) {
          d.add(
            DiagnosticCode.InvalidFieldFilter,
            variable,
            text,
            'A range is min..max with min at most max.',
          );
          return undefined;
        }
        values.push([min, max]);
        continue;
      }
      values.push(Scanner.unquote(part));
    }

    return new FieldFilter(field, { op: FilterOp.Equals, values }, op === '!=', prefix === '?');
  }

  /** Returns undefined after E_INVALID_REGEX. */
  static pattern(
    field: string,
    pattern: string,
    negate: boolean,
    optional: boolean,
    variable: string,
    d: Diagnostics,
    dialect: Dialect = Dialect.Portable,
  ): FieldFilter | undefined {
    const regex = Pattern.load(pattern, dialect, variable, d);
    if (regex === undefined) {
      return undefined;
    }
    return new FieldFilter(field, { op: FilterOp.Regex, regex, pattern }, negate, optional);
  }

  /** @param lookup field name => value; undefined or null when missing */
  matches(lookup: Lookup): boolean {
    const value = lookup(this.field);
    const missing = value === undefined || value === null || value === '';
    const test = this.test;

    if (test.op === FilterOp.Present) {
      return !missing !== this.negate;
    }
    if (missing) {
      return this.optional;
    }

    if (test.op === FilterOp.Compare) {
      const number = numberOf(value);
      if (number === undefined) {
        return false; // not a number: never matches
      }
      switch (test.operator) {
        case '<':
          return number < test.limit;
        case '<=':
          return number <= test.limit;
        case '>':
          return number > test.limit;
        default:
          return number >= test.limit;
      }
    }

    const text = textOf(value);
    if (text === undefined) {
      return false;
    }
    const hit =
      test.op === FilterOp.Regex ? test.regex.test(text) : matchesAny(text, value, test.values);
    return hit !== this.negate;
  }
}

function matchesAny(text: string, raw: unknown, values: readonly Value[]): boolean {
  for (const value of values) {
    if (typeof value !== 'string') {
      const number = numberOf(raw);
      if (number !== undefined && number >= value[0] && number <= value[1]) {
        return true;
      }
      continue;
    }
    if (value === text || (Glob.isGlob(value) && Glob.matches(value, text))) {
      return true;
    }
  }
  return false;
}
