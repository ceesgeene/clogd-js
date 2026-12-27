import type { Condition } from '../extension/Condition.js';
import type { Diagnostics } from '../extension/Diagnostics.js';
import type { PatternsExtension } from '../extension/PatternsExtension.js';

interface PatternVariable {
  variable: string;
  pattern: string;
}

/**
 * The include and exclude variables of one scope: global ("") or one sink ("STDERR_").
 *
 * @internal
 */
export class PatternVariables {
  private constructor(
    private readonly include: readonly PatternVariable[],
    private readonly exclude: readonly PatternVariable[],
  ) {}

  /**
   * Reads the INCLUDE and EXCLUDE variables after start, by name and by prefix.
   *
   * @param get value by name without prefix
   * @param withPrefix values by name prefix, without prefix
   * @param display the name as shown in diagnostics
   */
  static read(
    start: string,
    get: (name: string) => string | undefined,
    withPrefix: (start: string) => Map<string, string>,
    display: (name: string) => string,
  ): PatternVariables {
    const scope: Record<'include' | 'exclude', PatternVariable[]> = { include: [], exclude: [] };
    for (const kind of ['include', 'exclude'] as const) {
      const base = start + kind.toUpperCase();
      const found = withPrefix(`${base}_`);
      const plain = get(base);
      const all: [string, string][] = plain === undefined ? [] : [[base, plain]];
      all.push(...found);
      for (const [name, value] of all) {
        scope[kind].push({ variable: display(name), pattern: value });
      }
    }
    return new PatternVariables(scope.include, scope.exclude);
  }

  /** Returns the variables that set a pattern, as shown in diagnostics; an empty value disables one. */
  variables(): string[] {
    return [...this.include, ...this.exclude]
      .filter((p) => p.pattern !== '')
      .map((p) => p.variable);
  }

  /** Returns the exclude vetoes, plus one veto that drops records matching no include. */
  vetoes(patterns: PatternsExtension, d: Diagnostics): Condition[][][] {
    const vetoes = this.excludeVetoes(patterns, d);
    const includes = this.includeConditions(patterns, d);
    if (includes.length > 0) {
      vetoes.push([includes]);
    }
    return vetoes;
  }

  /** Returns one veto per exclude variable: the template matches P. */
  excludeVetoes(patterns: PatternsExtension, d: Diagnostics): Condition[][][] {
    const vetoes: Condition[][][] = [];
    for (const p of this.exclude) {
      if (p.pattern === '') {
        continue; // empty = disabled
      }
      const condition = patterns.template(p.pattern, false, p.variable, d);
      if (condition !== undefined) {
        vetoes.push([[condition]]);
      }
    }
    return vetoes;
  }

  /**
   * Returns a condition "the template does not match P" per include variable.
   *
   * The caller ORs them into one veto.
   */
  includeConditions(patterns: PatternsExtension, d: Diagnostics): Condition[] {
    const includes: Condition[] = [];
    for (const p of this.include) {
      if (p.pattern === '') {
        continue;
      }
      const condition = patterns.template(p.pattern, true, p.variable, d);
      if (condition !== undefined) {
        includes.push(condition);
      }
    }
    return includes;
  }
}
