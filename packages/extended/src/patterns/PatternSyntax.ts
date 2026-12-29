import { DiagnosticCode } from '@clogd/core';
import { type Diagnostics, Scanner } from '@clogd/core/extension';
import { trim } from '../internal/text.js';

/** Characters that end a bare pattern. */
const PATTERN_END = '~/: \t\r\n=;,|[]{}"';

/**
 * The patterns in a pattern item, a directive pattern or the text after "/".
 *
 * One or more "~P" and "!~P"; P is quoted or bare. A bare P ends at a character that has a meaning
 * of its own in a directive.
 */
export const PatternSyntax = {
  /** Reads one or more "~P" / "!~P": negate and regex per pattern; undefined after a reported error. */
  read(text: string, variable: string, d: Diagnostics): [boolean, string][] | undefined {
    const item = text;
    const out: [boolean, string][] = [];
    let s = trim(text);
    while (s !== '') {
      const negate = s.startsWith('!~');
      if (!negate && !s.startsWith('~')) {
        d.add(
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
        d.add(DiagnosticCode.InvalidItem, variable, item, 'Empty pattern.');
        return undefined;
      }
      out.push([negate, regex]);
    }
    return out;
  },
} as const;

function trimStart(s: string): string {
  return s.replace(/^[ \t\n\r\0\v]+/, '');
}
