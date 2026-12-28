/**
 * What one FieldFilter tests.
 *
 * @internal
 */
export const FilterOp = {
  Present: 'present', // f, !f
  Equals: 'equals', // f=a|b*, f!=a
  Regex: 'regex', // f=~"re", f!~"re"
  Compare: 'compare', // f<n, f<=n, f>n, f>=n: numeric order
  Span: 'span', // [name], [name{…}], [{…}]: the spans around the record
} as const;

export type FilterOp = (typeof FilterOp)[keyof typeof FilterOp];
