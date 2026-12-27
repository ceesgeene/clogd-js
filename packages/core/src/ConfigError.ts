import type { Diagnostic } from './Diagnostic.js';

/** Thrown by ConfigBuilder.build() with OnError.Throw when the configuration has errors. */
export class ConfigError extends Error {
  /** Every diagnostic, warnings included. */
  readonly diagnostics: readonly Diagnostic[];

  constructor(diagnostics: readonly Diagnostic[]) {
    const errors = diagnostics.filter((d) => d.isError()).length;
    super(
      `The logging configuration has ${errors} error${errors === 1 ? '' : 's'}:\n${diagnostics
        .map((d) => `- ${d}`)
        .join('\n')}`,
    );
    this.name = 'ConfigError';
    this.diagnostics = diagnostics;
  }
}
