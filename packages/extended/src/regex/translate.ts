/** JavaScript's syntax characters: escaped, they stay escaped. */
const SYNTAX = '^$\\.*+?()[]{}|/';

/** POSIX classes, which RE2 and PCRE accept inside […], as JavaScript ranges. */
const POSIX: Readonly<Record<string, string>> = {
  alnum: '0-9A-Za-z',
  alpha: 'A-Za-z',
  ascii: '\\x00-\\x7F',
  blank: '\\t ',
  cntrl: '\\x00-\\x1F\\x7F',
  digit: '0-9',
  graph: '!-~',
  lower: 'a-z',
  print: ' -~',
  punct: '!-\\/:-@\\[-`{-~',
  space: '\\t\\n\\v\\f\\r ',
  upper: 'A-Z',
  word: '0-9A-Za-z_',
  xdigit: '0-9A-Fa-f',
};

/**
 * Writes a pattern of the RE2-compatible subset as a JavaScript RegExp source and flags.
 *
 * JavaScript reads some of the subset's syntax differently or not at all, so it is rewritten:
 * - flags: a leading (?i), (?s) or (?m) becomes a RegExp flag, and a later one (?i:…) up to the end
 *   of its group, which needs RegExp modifiers (Node 23 and later);
 * - (?P<name>…) becomes (?<name>…); \A and \z become lookarounds; \x{263A} becomes \u{263A};
 *   \pL becomes \p{L}, and a script such as \p{Greek} becomes \p{Script=Greek};
 * - [:alpha:] and the other POSIX classes inside […] become ranges;
 * - a literal {, } or ] outside a class, and escaped punctuation such as \- or \#, become what the
 *   u flag accepts.
 *
 * Returns an error message for what has no JavaScript equivalent.
 */
export function translate(pattern: string): { source: string; flags: string } | { error: string } {
  let p = pattern;
  let flags = '';
  for (
    let lead = /^\(\?([a-zA-Z]+)\)/.exec(p);
    lead !== null;
    lead = /^\(\?([a-zA-Z]+)\)/.exec(p)
  ) {
    for (const flag of lead[1] as string) {
      if (!'ims'.includes(flag)) {
        return { error: `uses the (?${flag}) flag, which JavaScript has no equivalent of` };
      }
      if (!flags.includes(flag)) {
        flags += flag;
      }
    }
    p = p.slice(lead[0].length);
  }

  let out = '';
  let inClass = false;
  /** Per open group: how many (?flags: groups a (?flags) opened in it. */
  const closers: number[] = [0];
  for (let i = 0; i < p.length; i++) {
    const c = p[i] as string;
    const next = p[i + 1] ?? '';

    if (c === '\\') {
      if (next === '') {
        return { error: 'ends with a backslash' };
      }
      if (/[A-Za-z0-9]/.test(next)) {
        if (next === 'A' && !inClass) {
          out += '(?<![\\s\\S])';
        } else if (next === 'z' && !inClass) {
          out += '(?![\\s\\S])';
        } else if (next === 'x' && p[i + 2] === '{') {
          const code = /^\\x\{([0-9A-Fa-f]+)\}/.exec(p.slice(i));
          if (code === null) {
            return { error: 'uses \\x{ without a hexadecimal code point' };
          }
          out += `\\u{${code[1]}}`;
          i += code[0].length - 1;
          continue;
        } else if ((next === 'p' || next === 'P') && p[i + 2] === '{') {
          const close = p.indexOf('}', i + 3);
          if (close === -1) {
            return { error: `uses \\${next}{ without a closing brace` };
          }
          out += `\\${next}{${property(p.slice(i + 3, close))}}`;
          i = close;
          continue;
        } else if ((next === 'p' || next === 'P') && /[A-Za-z]/.test(p[i + 2] ?? '')) {
          out += `\\${next}{${p[i + 2]}}`;
          i += 2;
          continue;
        } else if (next === 'Q' || next === 'C') {
          return { error: `uses \\${next}, which JavaScript has no equivalent of` };
        } else {
          out += c + next;
        }
        i++;
        continue;
      }
      // Escaped punctuation is a literal; the u flag only accepts the syntax characters escaped.
      out += SYNTAX.includes(next) || (inClass && next === '-') ? c + next : next;
      i++;
      continue;
    }

    if (inClass) {
      const posix = /^\[:(\^?)([a-z]+):\]/.exec(p.slice(i));
      if (posix !== null) {
        const range = POSIX[posix[2] as string];
        if (range === undefined || posix[1] === '^') {
          return {
            error: `uses [${posix[0].slice(1, -1)}], which JavaScript has no equivalent of here`,
          };
        }
        out += range;
        i += posix[0].length - 1;
        continue;
      }
      if (c === ']') {
        inClass = false;
      }
      out += c === '[' ? '\\[' : c;
      continue;
    }

    switch (c) {
      case '[': {
        inClass = true;
        out += c;
        if (next === '^') {
          out += next;
          i++;
        }
        if (p[i + 1] === ']') {
          out += '\\]'; // a ] first in a class is a literal
          i++;
        }
        continue;
      }
      case ']':
        out += '\\]';
        continue;
      case '{': {
        const quantifier = /^\{\d+(,\d*)?\}/.exec(p.slice(i));
        if (quantifier !== null && out !== '') {
          out += quantifier[0];
          i += quantifier[0].length - 1;
        } else {
          out += '\\{';
        }
        continue;
      }
      case '}':
        out += '\\}';
        continue;
      case '(': {
        if (next === '?') {
          const inline = /^\(\?([a-zA-Z]+)\)/.exec(p.slice(i));
          if (inline !== null) {
            const set = inline[1] as string;
            if ([...set].some((f) => !'ims'.includes(f))) {
              return { error: `uses the (?${set}) flag, which JavaScript has no equivalent of` };
            }
            out += `(?${set}:`;
            closers[closers.length - 1] = (closers.at(-1) ?? 0) + 1;
            i += inline[0].length - 1;
            continue;
          }
          if (p.startsWith('P<', i + 2)) {
            out += '(?<';
            i += 3;
            closers.push(0);
            continue;
          }
        }
        closers.push(0);
        out += c;
        continue;
      }
      case ')': {
        out += ')'.repeat(closers.pop() ?? 0);
        if (closers.length === 0) {
          closers.push(0); // an unbalanced ")": RegExp refuses it
        }
        out += c;
        continue;
      }
      default:
        out += c;
    }
  }
  out += ')'.repeat(closers.pop() ?? 0);
  return { source: out, flags };
}

/** Returns a Unicode property as JavaScript names it: RE2 names scripts without "Script=". */
function property(name: string): string {
  if (name.includes('=')) {
    return name;
  }
  try {
    new RegExp(`\\p{${name}}`, 'u');
    return name;
  } catch {
    return `Script=${name}`;
  }
}
