import type { DiagnosticCode } from './DiagnosticCode.js';

/** One finding about a configuration. */
export class Diagnostic {
  constructor(
    /** The normative code, such as E_UNKNOWN_LEVEL. */
    readonly code: DiagnosticCode,
    /** The variable it was found in, such as LOG_STDERR. */
    readonly variable: string,
    /** The offending text. */
    readonly text: string,
    /** What is wrong, in words; implementation-defined. */
    readonly message: string,
  ) {}

  /** Tells whether this is an error (E_) rather than a warning (W_). */
  isError(): boolean {
    return this.code.startsWith('E_');
  }

  toString(): string {
    return `${this.code} in ${this.variable}: ${this.message} (${this.text})`;
  }
}
