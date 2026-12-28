/** The whitespace PHP's trim() and the grammar strip: spaces, tabs, line breaks, NUL and vertical tab. */
const EDGES = /^[ \t\n\r\0\v]+|[ \t\n\r\0\v]+$/g;

/**
 * Trims the grammar's whitespace, unlike String.prototype.trim(), which also trims U+00A0.
 *
 * @internal
 */
export function trim(s: string): string {
  return s.replace(EDGES, '');
}

/** A number written as text, with optional whitespace around it: " 5", "0.5", ".5", "1e3", "-2". */
const NUMERIC = /^[ \t\n\r\v\f]*[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?[ \t\n\r\v\f]*$/;

/**
 * Returns the number a field value holds, or undefined when it holds none.
 *
 * A number, a bigint, or a string that is a number. Booleans are not numbers.
 *
 * @internal
 */
export function numberOf(value: unknown): number | undefined {
  if (typeof value === 'number') {
    return value;
  }
  if (typeof value === 'bigint') {
    return Number(value);
  }
  return typeof value === 'string' && NUMERIC.test(value) ? Number(value) : undefined;
}

/**
 * Returns a field value as the text that values, globs and regexes match.
 *
 * true and false for booleans; undefined for anything other than a string, number, bigint or
 * boolean, which then never matches.
 *
 * @internal
 */
export function textOf(value: unknown): string | undefined {
  switch (typeof value) {
    case 'string':
      return value;
    case 'number':
    case 'bigint':
      return String(value);
    case 'boolean':
      return value ? 'true' : 'false';
    default:
      return undefined;
  }
}
