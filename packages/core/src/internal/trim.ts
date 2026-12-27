const EDGES = /^[ \t\n\r\0\v]+|[ \t\n\r\0\v]+$/g;

/**
 * Trims the whitespace of the grammar (spaces, tabs and line breaks) plus NUL and vertical tab.
 *
 * String.prototype.trim() also trims Unicode spaces such as U+00A0, which the grammar keeps.
 *
 * @internal
 */
export function trim(s: string): string {
  return s.replace(EDGES, '');
}
