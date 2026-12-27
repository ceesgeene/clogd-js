import { Diagnostic } from '../Diagnostic.js';
import type { DiagnosticCode } from '../DiagnosticCode.js';

/** Collects the diagnostics of one load; profiles add theirs while parsing. */
export class Diagnostics {
  /** Deduplicated: a shared directive is parsed once per sink. */
  private readonly items = new Map<string, Diagnostic>();

  /** Lint-only findings: Config.lint(), never Config.diagnostics(). */
  private readonly lints = new Map<string, Diagnostic>();

  add(code: DiagnosticCode, variable: string, text: string, message: string): void {
    const key = `${code}\0${variable}\0${text}`;
    if (!this.items.has(key)) {
      this.items.set(key, new Diagnostic(code, variable, text, message));
    }
  }

  /** Adds a finding for Config.lint() only, such as W_NONPORTABLE_REGEX. */
  lint(code: DiagnosticCode, variable: string, text: string, message: string): void {
    const key = `${code}\0${variable}\0${text}`;
    if (!this.lints.has(key)) {
      this.lints.set(key, new Diagnostic(code, variable, text, message));
    }
  }

  linted(): Diagnostic[] {
    return [...this.lints.values()];
  }

  count(): number {
    return this.items.size;
  }

  all(): Diagnostic[] {
    return [...this.items.values()];
  }
}
