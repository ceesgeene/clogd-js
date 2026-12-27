import { trim } from '../internal/trim.js';

/**
 * Scans directive text for separators outside [ ], { } and " ", and strips comment lines.
 *
 * Offsets are UTF-16 code units. Every character the grammar gives a meaning is ASCII, so they
 * never fall inside a character outside the Basic Multilingual Plane.
 */
export const Scanner = {
  /** Returns the trimmed parts; empty parts are kept. */
  split(s: string, separator: string): string[] {
    const parts: string[] = [];
    let start = 0;
    topLevel(s).forEach((top, i) => {
      if (top && s[i] === separator) {
        parts.push(trim(s.slice(start, i)));
        start = i + 1;
      }
    });
    parts.push(trim(s.slice(start)));
    return parts;
  },

  /** Returns the non-empty trimmed parts. */
  list(s: string, separator = ','): string[] {
    return Scanner.split(s, separator).filter((p) => p !== '');
  },

  first(s: string, char: string): number | undefined {
    const mask = topLevel(s);
    for (let i = 0; i < mask.length; i++) {
      if (mask[i] && s[i] === char) {
        return i;
      }
    }
    return undefined;
  },

  last(s: string, char: string): number | undefined {
    const mask = topLevel(s);
    for (let i = mask.length - 1; i >= 0; i--) {
      if (mask[i] && s[i] === char) {
        return i;
      }
    }
    return undefined;
  },

  /** Returns the text outside brackets and quotes. */
  outside(s: string): string {
    let out = '';
    topLevel(s).forEach((top, i) => {
      if (top) {
        out += s[i];
      }
    });
    return out;
  },

  /**
   * Returns the offset of the start of a target's last block.
   *
   * That is the "[" or "{" that matches a final "]" or "}".
   */
  blockStart(s: string): number | undefined {
    if (!s.endsWith(']') && !s.endsWith('}')) {
      return undefined;
    }
    const stack: number[] = [];
    let quoted = false;
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (quoted && c === '\\') {
        i++; // skip the escaped character
      } else if (c === '"') {
        quoted = !quoted;
      } else if (!quoted && (c === '[' || c === '{')) {
        stack.push(i);
      } else if (!quoted && (c === ']' || c === '}') && stack.length > 0) {
        const open = stack.pop() as number;
        if (i === s.length - 1) {
          return (s[open] === '[') === (c === ']') ? open : undefined;
        }
      }
    }
    return undefined;
  },

  balanced(s: string): boolean {
    const stack: string[] = [];
    let quoted = false;
    for (let i = 0; i < s.length; i++) {
      const c = s[i];
      if (quoted && c === '\\') {
        i++; // skip the escaped character
      } else if (c === '"') {
        quoted = !quoted;
      } else if (quoted) {
        // inside quotes: brackets do not count
      } else if (c === '[' || c === '{') {
        stack.push(c);
      } else if (c === ']' || c === '}') {
        if (stack.pop() !== (c === ']' ? '[' : '{')) {
          return false;
        }
      }
    }
    return !quoted && stack.length === 0;
  },

  /**
   * Returns the offset of the quote that closes the one at open; undefined when unclosed.
   *
   * Escaped quotes are skipped.
   */
  closingQuote(s: string, open: number): number | undefined {
    for (let i = open + 1; i < s.length; i++) {
      if (s[i] === '\\') {
        i++;
      } else if (s[i] === '"') {
        return i;
      }
    }
    return undefined;
  },

  /**
   * Strips the quotes and turns \" into " and \\ into \; other backslashes stay.
   *
   * Unquoted text is returned as it is.
   */
  unquote(s: string): string {
    const t = trim(s);
    if (t.length < 2 || !t.startsWith('"') || !t.endsWith('"')) {
      return t;
    }
    return t.slice(1, -1).replace(/\\(["\\])/g, '$1');
  },

  /** Drops lines whose first non-whitespace character is "#". */
  stripComments(s: string): string {
    if (!s.includes('#')) {
      return s; // the usual case: no comment lines to drop
    }
    return s
      .split(/\r\n|[\n\v\f\r\u0085\u2028\u2029]/)
      .filter((line) => !trim(line).startsWith('#'))
      .join('\n');
  },
} as const;

/** Tells, per code unit, whether it is outside brackets and quotes. */
function topLevel(s: string): boolean[] {
  const mask: boolean[] = [];
  let depth = 0;
  let quoted = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted && c === '\\' && i + 1 < s.length) {
      mask[i] = false; // an escape inside quotes
      mask[i + 1] = false;
      i++;
    } else if (c === '"') {
      quoted = !quoted;
      mask[i] = false;
    } else if (!quoted && (c === '[' || c === '{')) {
      depth++;
      mask[i] = false;
    } else if (!quoted && (c === ']' || c === '}') && depth > 0) {
      depth--;
      mask[i] = false;
    } else {
      mask[i] = !quoted && depth === 0;
    }
  }
  return mask;
}
