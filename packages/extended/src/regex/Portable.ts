/**
 * The RE2-compatible regex subset: what RE2 and PCRE read the same way.
 *
 * Besides what RE2 lacks (lookaround, backreferences, atomic groups, possessive quantifiers,
 * recursion, conditionals), it leaves out syntax that engines accept with different meanings: the
 * class operators &&, -- and ~~, and the \< and \> escapes.
 *
 * A scan of the pattern's text, not a parse: it does not check that the pattern compiles.
 */
export const Portable = {
  /** Returns why the pattern is outside the subset, or undefined when it is inside. */
  violation(p: string): string | undefined {
    let inClass = false;
    for (let i = 0; i < p.length; i++) {
      const c = p[i] as string;
      const next = p[i + 1] ?? '';

      if (c === '\\') {
        if (!inClass && ((next >= '1' && next <= '9') || next === 'k' || next === 'g')) {
          return 'uses a backreference, which the RE2 subset does not allow';
        }
        if (!inClass && (next === '<' || next === '>')) {
          return 'uses \\< or \\>, which engines read differently (word boundary or a literal)';
        }
        if ('pPx'.includes(next) && p[i + 2] === '{') {
          // \p{L}, \x{263A}: their closing brace does not end a quantifier.
          const close = p.indexOf('}', i + 3);
          i = close === -1 ? p.length : close;
          continue;
        }
        i++;
        continue;
      }
      if (inClass) {
        if (c === ']') {
          inClass = false;
        } else if ((c === '&' || c === '-' || c === '~') && next === c) {
          return `uses ${c}${c} in a class, which engines read differently (a set operator or literal characters)`;
        }
        continue;
      }
      if (c === '[') {
        inClass = true;
        if (next === '^') {
          i++;
        }
        if (p[i + 1] === ']') {
          i++;
        }
        continue;
      }
      if (c === '(' && next === '?') {
        const rest = p.slice(i + 2, i + 4);
        if (
          rest !== '' &&
          ('=!>(|R&#+0123456789'.includes(rest[0] as string) || ['<=', '<!', 'P>'].includes(rest))
        ) {
          return 'uses lookaround, an atomic group, recursion, a conditional or a comment, which the RE2 subset does not allow';
        }
        i++;
        continue;
      }
      if ('*+?}'.includes(c) && next === '+') {
        return 'uses a possessive quantifier, which the RE2 subset does not allow';
      }
    }
    return undefined;
  },
} as const;
