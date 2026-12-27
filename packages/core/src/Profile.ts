/**
 * The spec's conformance profiles.
 *
 * @clogd/core implements Core; Extensions adds the extended profiles, which @clogd/extended
 * provides.
 */
export const Profile = {
  /** Levels, channels, globs, groups, sections, sinks, context. */
  Core: 'core',
  /** Field blocks {…}, comparisons, vetoes with blocks. */
  Fields: 'fields',
  /** Pattern items, directive patterns, /regex, include and exclude variables. */
  Patterns: 'patterns',
  /** Span blocks […]. */
  Spans: 'spans',
} as const;

export type Profile = (typeof Profile)[keyof typeof Profile];
