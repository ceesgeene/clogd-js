/** What ConfigBuilder.build() does with a configuration that has errors (E_ diagnostics). */
export const OnError = {
  /** Refuses the configuration, the default: build() throws a ConfigError with every diagnostic. */
  Throw: 'throw',
  /**
   * Drops what is invalid, but builds no sink that would lose a filter that keeps records out.
   *
   * Such a filter is a veto, a pattern item, the /regex suffix, or an include or exclude variable.
   */
  Block: 'block',
  /** Drops what is invalid and builds every sink; diagnostics are the only trace. */
  Drop: 'drop',
} as const;

export type OnError = (typeof OnError)[keyof typeof OnError];
