import { DiagnosticCode } from '../DiagnosticCode.js';
import type { Condition } from '../extension/Condition.js';
import type { Diagnostics } from '../extension/Diagnostics.js';
import type { PatternsExtension } from '../extension/PatternsExtension.js';
import { Scanner } from '../extension/Scanner.js';
import { trim } from './trim.js';

/** A directive pattern: negate, regex. */
export type DirectivePattern = readonly [boolean, string];

/** Characters that end a bare pattern. */
const PATTERN_END = '~/: \t\r\n=;,|[]{}"';

/**
 * The syntax of the Patterns profile inside a directive.
 *
 * Pattern items "~P" and "!~P", directive patterns "T~P=level" and the "/regex" suffix; P is
 * quoted or bare. The extension turns each pattern into a condition on the record's template.
 *
 * @internal
 */
export class PatternParser {
  constructor(
    private readonly d: Diagnostics,
    private readonly patterns: PatternsExtension,
  ) {}

  /** Tells whether an item is a pattern item: "~P" or "!~P" at the start of an item. */
  static isItem(item: string): boolean {
    return item.startsWith('~') || item.startsWith('!~');
  }

  /**
   * Splits Rust's "/regex" suffix off a directive: everything after the first top-level "/".
   *
   * Returns the directive without the suffix, and the trimmed regex or undefined.
   */
  static splitSuffix(directive: string): [string, string | undefined] {
    const slash = Scanner.first(directive, '/');
    if (slash === undefined) {
      return [directive, undefined];
    }
    return [directive.slice(0, slash), trim(directive.slice(slash + 1))];
  }

  /**
   * Splits directive patterns off a target: "a[s]{f=v}!~P" gives ["a[s]{f=v}", "!~P"].
   *
   * Returns the target, and the pattern text or undefined.
   */
  static splitTarget(target: string): [string, string | undefined] {
    const tilde = Scanner.first(target, '~');
    if (tilde === undefined) {
      return [target, undefined];
    }
    const cut = tilde > 0 && target[tilde - 1] === '!' ? tilde - 1 : tilde;
    return [trim(target.slice(0, cut)), target.slice(cut)];
  }

  /** Reads one or more "~P" / "!~P"; undefined after a reported error. */
  parse(text: string, variable: string): DirectivePattern[] | undefined {
    const item = text;
    const out: DirectivePattern[] = [];
    let s = trim(text);
    while (s !== '') {
      const negate = s.startsWith('!~');
      if (!negate && !s.startsWith('~')) {
        this.d.add(
          DiagnosticCode.InvalidItem,
          variable,
          item,
          s.startsWith('=')
            ? 'Pattern items have no level; quote a pattern that contains "=".'
            : 'Expected ~pattern or !~pattern.',
        );
        return undefined;
      }
      s = trimStart(s.slice(negate ? 2 : 1));

      let regex: string;
      if (s.startsWith('"')) {
        const end = Scanner.closingQuote(s, 0);
        if (end === undefined) {
          return undefined; // reported as E_UNBALANCED
        }
        regex = Scanner.unquote(s.slice(0, end + 1));
        s = trimStart(s.slice(end + 1));
      } else {
        let length = 0;
        while (length < s.length && !PATTERN_END.includes(s[length] as string)) {
          length++;
        }
        // In "a!~b" the "!" starts the next pattern.
        if (length > 0 && s[length - 1] === '!' && s[length] === '~') {
          length--;
        }
        regex = s.slice(0, length);
        s = trimStart(s.slice(length));
      }

      if (regex === '') {
        this.d.add(DiagnosticCode.InvalidItem, variable, item, 'Empty pattern.');
        return undefined;
      }
      out.push([negate, regex]);
    }
    return out;
  }

  /**
   * Parses one pattern item.
   *
   * "!~P" becomes a veto on a matching template; "~P" joins the include veto as a not-matching
   * condition. Returns false when the item was invalid and dropped.
   */
  item(item: string, variable: string, vetoes: Condition[][][], includes: Condition[]): boolean {
    const patterns = this.parse(item, variable);
    if (patterns === undefined) {
      return false;
    }
    const [pattern] = patterns;
    if (patterns.length !== 1 || pattern === undefined) {
      this.d.add(DiagnosticCode.InvalidItem, variable, item, 'A pattern item holds one pattern.');
      return false;
    }
    return this.add(pattern, variable, vetoes, includes);
  }

  /**
   * Parses the "/regex" suffix, the same as a final item ~"regex".
   *
   * Returns false when the suffix was invalid and dropped.
   */
  suffix(regex: string, variable: string, vetoes: Condition[][][], includes: Condition[]): boolean {
    if (regex === '') {
      this.d.add(DiagnosticCode.InvalidItem, variable, '/', 'Empty regex after "/".');
      return false;
    }
    return this.add([false, regex], variable, vetoes, includes);
  }

  /**
   * Returns the directive patterns as conditions on the template.
   *
   * They are added to every block of the directive. Returns undefined when one does not compile:
   * never widen a rule.
   */
  conditions(patterns: readonly DirectivePattern[], variable: string): Condition[] | undefined {
    const conditions: Condition[] = [];
    for (const [negate, regex] of patterns) {
      const condition = this.patterns.template(regex, negate, variable, this.d);
      if (condition === undefined) {
        return undefined;
      }
      conditions.push(condition);
    }
    return conditions;
  }

  /** Returns false when the pattern does not compile. */
  private add(
    [negate, regex]: DirectivePattern,
    variable: string,
    vetoes: Condition[][][],
    includes: Condition[],
  ): boolean {
    // "!~P" vetoes records whose template matches; "~P" joins the include veto as "does not match".
    const condition = this.patterns.template(regex, !negate, variable, this.d);
    if (condition === undefined) {
      return false;
    }
    if (negate) {
      vetoes.push([[condition]]);
    } else {
      includes.push(condition);
    }
    return true;
  }
}

function trimStart(s: string): string {
  return s.replace(/^[ \t\n\r\0\v]+/, '');
}
