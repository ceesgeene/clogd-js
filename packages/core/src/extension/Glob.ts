const cache = new Map<string, RegExp>();

/**
 * The spec's glob: * matches any run of characters, ? one character.
 *
 * Anchored and case-sensitive, on Unicode code points, with no special meaning for "/", "." or
 * "[".
 */
export const Glob = {
  isGlob(s: string): boolean {
    return s.includes('*') || s.includes('?');
  },

  /** Counts the code points before the first * or ?: the literal prefix rule selection ranks by. */
  prefixLength(glob: string): number {
    const end = glob.search(/[*?]/);
    return Glob.length(end === -1 ? glob : glob.slice(0, end));
  },

  /** Counts the code points other than * and ?. */
  literalCount(glob: string): number {
    return Glob.length(glob.replace(/[*?]/g, ''));
  },

  /** Counts the code points in a string. */
  length(s: string): number {
    let n = 0;
    for (const _ of s) {
      n++;
    }
    return n;
  },

  /**
   * Matches a channel name from a rule, group member or veto against a record's channel.
   *
   * The name is a glob, or a name that matches itself and, with a hierarchy separator, its
   * descendants (the name, the separator and at least one more character). A quoted name is never
   * a glob.
   */
  nameMatches(
    name: string,
    literal: boolean,
    channel: string,
    separator: string | undefined,
  ): boolean {
    if (!literal && Glob.isGlob(name)) {
      return Glob.matches(name, channel);
    }
    if (name === channel) {
      return true;
    }
    return (
      separator !== undefined &&
      channel.length > name.length + separator.length &&
      channel.startsWith(name + separator)
    );
  },

  matches(glob: string, value: string): boolean {
    let regex = cache.get(glob);
    if (regex === undefined) {
      regex = Glob.toRegex(glob);
      cache.set(glob, regex);
    }
    return regex.test(value);
  },

  toRegex(glob: string): RegExp {
    let out = '';
    for (const c of glob) {
      out += c === '*' ? '.*' : c === '?' ? '.' : c.replace(/[\\^$.*+?()[\]{}|/]/g, '\\$&');
    }
    return new RegExp(`^${out}$`, 'su');
  },
} as const;
